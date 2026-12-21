import assert from 'node:assert/strict'
import { createHmac, randomUUID } from 'node:crypto'
import { paymentHandler } from '../functions/payments/handler.ts'

// Only called by the disposable rehearsal. All network responses are synthetic.
export async function verifyRelease(client) {
  const query=async (sql,...args)=>(await client.query(sql,args)).rows[0].result
  await client.query('begin')
  try {
    await client.query(`
create function pg_temp.release_fixture() returns jsonb language plpgsql as $$
declare
  hotel uuid:=gen_random_uuid();
  guest uuid:=gen_random_uuid();
  manager uuid:=gen_random_uuid();
  category uuid:=gen_random_uuid();
  dish uuid:=gen_random_uuid();
  day date:=(now() at time zone 'Asia/Kolkata')::date;
  room_type uuid;
  triple uuid;
  stay jsonb;
  reviewed jsonb;
begin
  insert into auth.users(id,email,email_confirmed_at) values(guest,guest::text||'@example.invalid',now());
  insert into auth.identities(user_id,provider_id,provider,identity_data)
    select id,id::text,'google',jsonb_build_object('email',email,'email_verified',true) from auth.users where id=guest;
  insert into atithi_private.properties(id,slug,name,locality,state,status)
    values(hotel,'journey-lodge','Journey Lodge','Tenga','Arunachal Pradesh','published');
  insert into atithi_private.inventory_settings(property_id,hold_minutes) values(hotel,30);
  insert into atithi_private.room_categories(id,property_id,name,advance_booking_enabled,advance_percent)
    values(category,hotel,'Double',true,25);
  insert into public.rooms(property_id,category_id,code,name,capacity,nightly_rate_inr)
    values(hotel,category,'101','Triple',3,2000),(hotel,category,'102','Double',2,1500);
  select id into room_type from atithi_private.room_types where property_id=hotel and capacity=2;
  select id into triple from atithi_private.room_types where property_id=hotel and capacity=3;
  insert into public.meal_options(property_id,id,code,name,category,price_per_serving_inr)
    values(hotel,dish,'D','Dinner','Dinner',100.02);
  insert into auth.users(id,email,email_confirmed_at) values(manager,manager::text||'@example.invalid',now());
  insert into auth.identities(user_id,provider_id,provider,identity_data)
    select id,id::text,'google',jsonb_build_object('email',email,'email_verified',true) from auth.users where id=manager;
  insert into atithi_private.property_memberships(property_id,user_id,role) values(hotel,manager,'manager');

  update atithi_private.properties set registration='{"policies":{"confirmation":"approval","cancellation":"flexible"}}' where id=hotel;
  if jsonb_array_length(public.atithi_marketplace('Journey Lodge',day,day+2)->0->'candidates') is distinct from 2
    or jsonb_array_length(public.atithi_hotel_selection('journey-lodge',day,day+2)->'candidates') is distinct from 2
    then raise exception 'Expected two rooms'; end if;
    stay := jsonb_build_object('slug','journey-lodge','check_in',day,'check_out',day+2,'guests',5,
      'name','Fixture','phone','9999999999','requests','','choices',jsonb_build_array(
      jsonb_build_object('type',triple,'adults',3,'children','[]'::jsonb,
        'plan',jsonb_build_object('daily',jsonb_build_object(dish,1),(day+1)::text,'{}'::jsonb),
        'servings',jsonb_build_object(dish,1)),
      jsonb_build_object('type',room_type,'adults',2,'children','[]'::jsonb,'plan','{}'::jsonb,'servings','{}'::jsonb)));
    reviewed:=public.atithi_checkout(guest,stay,null,null);

  return jsonb_build_object('guest',guest,'manager',manager,'hotel',hotel,'arrival',day,'departure',day+2,
    'quote',reviewed->'quote','id',public.atithi_checkout(guest,stay,gen_random_uuid(),reviewed->>'version')->>'id');
end $$`)
    const {guest,manager,hotel,arrival,departure,quote,id}=await query('select pg_temp.release_fixture() result')
    assert.equal(quote.total,'7100.02')
    const rpc=(...args)=>query('select public.atithi_payments($1,$2,$3) result',...args)
    const booking=()=>query('select public.atithi_guest_stays($1,$2)->0 result',guest,id)
    const calendar=()=>query("select public.atithi_calendar($1,$2,'calendar',$3)->'rooms' result",manager,hotel,{arrival,departure})
    const config={key:'rzp_test_fixture',secret:'fixture',worker:'worker-fixture',webhook:'hook-fixture'}
    const order='order_Release'
    const capture={id:'pay_Release',order_id:order,amount:177501,currency:'INR',status:'captured',captured:true}
    let offline=true
    const handler=paymentHandler({config,rpc,verify:async()=>({id:guest}),send:async url=>{
      if(offline)throw new Error('Simulated provider outage')
      return globalThis.Response.json(url.endsWith('/orders')?{...capture,id:order,receipt:id}:
        url.endsWith('/payments')?{items:[capture]}:capture)
    }})
    const post=(body,headers={authorization:'Bearer fixture'})=>handler(new globalThis.Request('https://example.invalid/payments',{
      method:'POST',headers,body:JSON.stringify(body),
    }))
    assert.equal((await post({action:'order',id})).status,503)
    // Simulate expiry of the order-creation lease without sleeping for 45 seconds.
    await client.query('savepoint retry')
    await assert.rejects(rpc(guest,'order',{id}),{code:'PT409'})
    await client.query('rollback to retry')
    await client.query("update atithi_private.reservations set ordering_until=now()-interval '1 second' where id=$1",[id])
    offline=false
    assert.deepEqual(await (await post({action:'order',id})).json(),{order,key:config.key,amount:177501})
    offline=true
    assert.equal((await post({action:'refresh',id})).status,503)
    assert.deepEqual((await calendar()).map(r=>r.events[0].state),['Held','Held'])
    const event={event:'payment.captured',payload:{payment:{entity:capture}}}
    const headers={'x-razorpay-signature':createHmac('sha256',config.webhook).update(JSON.stringify(event)).digest('hex')}
    offline=false
    assert.equal((await post({...event,changed:true},headers)).status,401)
    const captures=()=>query("select count(*)::int result from atithi_private.payment_events where reservation_id=$1 and kind='captured'",id)
    assert.equal(await captures(),0)
    assert.equal((await post({action:'refresh',id})).status,200)
    assert.equal(await captures(),1)
    for(let i=0;i<2;i++)assert.equal((await post(event,headers)).status,200)
    assert.equal(await captures(),1)
    assert.equal((await booking()).status,'awaiting_approval')
    await rpc(manager,'approve',{hotel,id})
    assert.equal((await booking()).status,'confirmed')
    const desk=(op,args={})=>query('select public.atithi_front_desk($1,$2,$3,$4) result',manager,hotel,op,{id,request:randomUUID(),...args})
    async function check(people,rooms) {
      const stats=await query("select public.atithi_team($1,'read',$2)#>'{hotels,0,activity}' result",manager,{property_id:hotel,period:'today'})
      for(const snapshot of [stats,await desk('read')]){
        assert.equal(snapshot.present,people)
        assert.equal(snapshot.occupied,rooms)
      }
    }
    await check(0,0)
    await desk('arrive',{line:1,adults:3,children:0})
    await check(3,1)
    await desk('arrive',{line:2,adults:2,children:0})
    await check(5,2)
    await desk('receipt',{method:'cash',amount:'5325.01'})
    await desk('depart',{line:1,reason:''})
    await check(2,1)
    await desk('depart',{line:2,reason:''})
    await check(0,0)
    assert.equal((await booking()).status,'completed')
    assert.equal((await booking()).outstanding,'0.00')
    const totals=await query("select public.atithi_operations($1,'report',$2)->'totals' result",manager,{hotel,start:arrival,end:arrival})
    assert.deepEqual([totals.advance,totals.offline,totals.net,totals.due],['1775.01','5325.01','7100.02','0.00'])
  } finally {
    await client.query('rollback')
  }
}
