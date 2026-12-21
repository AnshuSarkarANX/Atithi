// Disposable PostgreSQL only. No application credentials or linked project access.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readdirSync, readFileSync, mkdtempSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import process from 'node:process'

const { default: EmbeddedPostgres } = await import(pathToFileURL(resolve(process.argv[2],
  'node_modules/embedded-postgres/dist/index.js')).href)
const databaseDir = mkdtempSync(join(resolve(tmpdir()), 'atithi-property-'))
const pg = new EmbeddedPostgres({
  databaseDir, port: Number(process.argv[3] ?? 55472),
  user: 'postgres', password: randomUUID(), persistent: true,
  postgresFlags: ['-c', 'listen_addresses=127.0.0.1'], onLog: () => {},
})
const sql = file => readFileSync('supabase/' + file, 'utf8')
const migrations = readdirSync('supabase/migrations').filter(f => f.endsWith('.sql')).sort()
const target = '20261217000100_property_foundation.sql'
assert(migrations.includes(target))
const migration = sql('migrations/' + target)
const membershipMigration = sql('migrations/20261217000200_property_team.sql')
const registrationMigration = sql('migrations/20261217000300_registration.sql') + '\n' + sql('migrations/20261217000400_workspace.sql') +
  '\n' + sql('migrations/20261217000500_property_inventory.sql') + '\n' + sql('migrations/20261217000600_rates.sql') +
  '\n' + sql('migrations/20261217000700_marketplace.sql') + '\n' + sql('migrations/20261217000800_selection.sql') +
  '\n' + sql('migrations/20261217000900_reservations.sql') +
  '\n' + sql('migrations/20261217001000_payments.sql') +
  '\n' + sql('migrations/20261217001100_front_desk.sql') + '\n' + sql('migrations/20261217001200_calendar.sql') +
  '\n' + sql('migrations/20261217001300_metrics.sql') + '\n' + sql('migrations/20261217001400_messages.sql') +
  '\n' + sql('migrations/20261218000100_operations.sql') +
  '\n' + sql('migrations/20261218000200_child_policies.sql') +
  '\n' + sql('migrations/20261220000100_meal_policies.sql')
const lifecycleMigration = sql('migrations/20261221000100_membership_lifecycle.sql')
const accountRoleMigration = sql('migrations/20261221000200_canonical_account_roles.sql')
const roleTransitionMigration = sql('migrations/20261221000300_atomic_account_transitions.sql')
const guestRoleMigration = sql('migrations/20261221000400_guest_role_guards.sql')
const inviteNotificationMigration = sql('migrations/20261221000500_staff_invitation_notifications.sql')
const portfolioMigration = sql('migrations/20261221000600_portfolio_occupancy.sql')
const accountNotificationsMigration = sql('migrations/20261221000700_account_notifications.sql')
const tables = ['public.rooms','public.meal_options','public.bookings','atithi_private.inventory_settings',
  'atithi_private.room_categories','atithi_private.inquiries','atithi_private.notifications',
  'atithi_private.profiles','atithi_private.role_allowlist']

await pg.initialise()
await pg.start()
const client = pg.getPgClient()
const query = text => client.query(text)
async function snapshot() {
  const result = {}
  for (const table of tables) {
    const { rows } = await query(`select (to_jsonb(t)-'property_id'-'room_type_id')::text as original
      from ${table} t order by original`)
    result[table] = rows.map(row => row.original)
  }
  return result
}
async function checkSuites(inUpgrade = false) {
  for (const file of readdirSync('supabase/tests').filter(f => f.endsWith('.sql')).sort()) {
    const suite = sql('tests/' + file)
    if (inUpgrade) {
      // Preserve the outer transaction so the same cluster can test a fresh install.
      assert.match(suite, /^begin;\s*$/m)
      assert.match(suite, /rollback;\s*$/)
      await query(suite.replace(/^begin;/m, 'savepoint suite;')
        .replace(/rollback;\s*$/, 'rollback to suite; release savepoint suite;'))
    } else {
      await query(suite)
    }
    process.stdout.write(file + ' passed\n')
  }
}
try {
  await client.connect()
  process.stdout.write((await query('show server_version')).rows[0].server_version + '\n')
  await query(`create role anon; create role authenticated; create role service_role;
    create schema extensions; create schema auth;
    create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb);
    create table auth.identities(user_id uuid,provider_id text,provider text,identity_data jsonb);
    create schema storage;
    create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    create table storage.objects(bucket_id text,name text,primary key(bucket_id,name));
    create schema cron; create table cron.job(jobname text,active boolean);
    insert into cron.job values('atithi-expire-holds',true);`)
  for (const file of migrations.filter(f => f < target && !f.endsWith('_hold_cleanup.sql'))) {
    await query('begin;\n' + sql('migrations/' + file) + '\ncommit;')
  }
  // Start with an empty V1 schema. Roll back the entire upgrade rehearsal
  // before exercising the independent clean install on the same server.
  await query('begin')
  await query(sql('seed.sql').replace(/^begin;|^commit;/gm, ''))
  await query(sql('tests/fixtures/property-upgrade.sql'))
  const before = await snapshot()
  await query('savepoint corrupt')
  await query(`alter table public.rooms drop constraint rooms_category_id_fkey;
    update public.rooms set category_id=gen_random_uuid() where code='PINE'`)
  await assert.rejects(query(migration), {code: '23503'})
  await query('rollback to corrupt')
  assert.equal((await query("select to_regclass('atithi_private.properties') as id")).rows[0].id, null)
  assert.deepEqual(await snapshot(), before)
  await query(migration)
  assert.deepEqual(await snapshot(), before)
  assert.deepEqual((await query('select user_id,role from atithi_private.property_memberships')).rows,
    [{ user_id: '61000000-0000-4000-8000-000000000001', role: 'owner' }])
  await query(sql('tests/fixtures/verify-upgrade.sql'))
  // Simulate a revocation and a new owner between the two phase migrations.
  await query('savepoint changed_owners')
  const replacement = await query("select email from atithi_private.role_allowlist where role='staff'")
  await query(`update atithi_private.role_allowlist set role=case role
    when 'staff' then 'owner' else 'staff' end`)
  await query(membershipMigration)
  const reconciled = await query(`select u.email from atithi_private.property_memberships m
    join auth.users u on u.id=m.user_id where m.role='owner'`)
  assert.deepEqual(reconciled.rows, replacement.rows)
  await query('rollback to changed_owners')
  await query(membershipMigration)
  await query(registrationMigration)
  assert.deepEqual(await snapshot(), before)
  // Rehearse a genuine V2 upgrade before applying the lifecycle migration to the original fixture.
  await query('savepoint lifecycle_rehearsal')
  const lifecycleOwner = randomUUID(), lifecycleStaff = randomUUID()
  const lifeA = randomUUID(), lifeB = randomUUID()
  for (const id of [lifecycleOwner,lifecycleStaff]) {
    await client.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())',[id,id+'@example.invalid'])
    await client.query(`insert into auth.identities(user_id,provider_id,provider,identity_data)
      select id,id::text,'google',jsonb_build_object('email',email,'email_verified',true) from auth.users where id=$1`,[id])
  }
  for (const hotel of [lifeA,lifeB]) {
    await client.query('insert into atithi_private.properties(id,slug,name) values($1,$2,$2)',[hotel,hotel])
    await client.query("insert into atithi_private.property_memberships(property_id,user_id,role) values($1,$2,'owner')",[hotel,lifecycleOwner])
  }
  await client.query("insert into atithi_private.property_memberships(property_id,user_id,role) values($1,$2,'manager')",[lifeA,lifecycleStaff])
  await client.query(`insert into atithi_private.team_events(property_id,actor_id,action,member_id,new_role,created_at)
    values($1,$2,'accept',$2,'manager',timestamptz '2026-01-01 12:00:00+00')`,[lifeA,lifecycleStaff])
  await query('savepoint lifecycle_conflict')
  await client.query("insert into atithi_private.property_memberships(property_id,user_id,role) values($1,$2,'receptionist')",[lifeB,lifecycleStaff])
  await assert.rejects(query(lifecycleMigration),{code:'PT409'})
  await query('rollback to lifecycle_conflict')
  await query('savepoint lifecycle_mixed')
  await client.query("insert into atithi_private.property_memberships(property_id,user_id,role) values($1,$2,'owner')",[lifeB,lifecycleStaff])
  await assert.rejects(query(lifecycleMigration),{code:'PT409'})
  await query('rollback to lifecycle_mixed')
  await query('savepoint lifecycle_email_conflict')
  const duplicateIdentity = randomUUID()
  await client.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())',[duplicateIdentity,lifecycleStaff+'@example.invalid'])
  await client.query(`insert into auth.identities(user_id,provider_id,provider,identity_data)
    select id,id::text,'google',jsonb_build_object('email',email,'email_verified',true) from auth.users where id=$1`,[duplicateIdentity])
  await assert.rejects(query(lifecycleMigration),{code:'PT409'})
  await query('rollback to lifecycle_email_conflict')
  const oldMemberships = (await query('select property_id,user_id,role from atithi_private.property_memberships order by property_id,user_id')).rows
  await query(lifecycleMigration)
  assert.deepEqual((await query('select property_id,user_id,role from atithi_private.property_memberships order by property_id,user_id')).rows,oldMemberships)
  const joined = (await client.query('select joined_at,joined_at_estimated,status,removed_at,id from atithi_private.property_memberships where property_id=$1 and user_id=$2',[lifeA,lifecycleStaff])).rows[0]
  assert.equal(joined.joined_at.toISOString(),'2026-01-01T12:00:00.000Z')
  assert.equal(joined.joined_at_estimated,false)
  assert.equal(joined.status,'active')
  assert.equal(joined.removed_at,null)
  assert.ok(joined.id)
  assert.equal((await client.query('select count(*)::int as count from atithi_private.property_memberships where user_id=$1 and joined_at_estimated',[lifecycleOwner])).rows[0].count,2)
  await query('rollback to lifecycle_rehearsal')
  await query(lifecycleMigration)
  await query(accountRoleMigration)
  await query(roleTransitionMigration)
  await query(guestRoleMigration)
  await query(inviteNotificationMigration)
  await query(portfolioMigration)
  await query(accountNotificationsMigration)
  assert.deepEqual(await snapshot(),before)
  process.stdout.write('Membership lifecycle conflicts, backfill and preservation passed\n')
  process.stdout.write('Upgrade and rollback passed. Original rows ' +
    JSON.stringify(Object.fromEntries(Object.entries(before).map(([k,v]) => [k,v.length]))) + '\n')
  await checkSuites(true)
  await query('rollback')
  process.stdout.write('Clean replay with seed applied twice\n')
  await query('begin;\n' + migration + '\n' + membershipMigration + '\n' + registrationMigration + '\ncommit;')
  await client.query({text:lifecycleMigration, queryMode:'extended'})
  process.stdout.write('Membership lifecycle standalone extended-protocol migration passed\n')
  await query('begin;\n' + accountRoleMigration + '\n' + roleTransitionMigration + '\n' + guestRoleMigration + '\n' + inviteNotificationMigration + '\n' + portfolioMigration + '\n' + accountNotificationsMigration + '\ncommit;')
  await query(sql('seed.sql'))
  const seeded = await snapshot()
  await query(sql('seed.sql'))
  assert.deepEqual(await snapshot(), seeded)
  await checkSuites()
  // Two independent connections race to save the same optional choice.
  const owner = randomUUID()
  const hotel = randomUUID()
  await client.query("insert into auth.users(id,email,email_confirmed_at) values ($1,$2,now())",
    [owner,owner+'@example.invalid'])
  await client.query(`insert into auth.identities(user_id,provider_id,provider,identity_data)
    select id,id::text,'google',jsonb_build_object('email',email,'email_verified',true)
    from auth.users where id=$1`, [owner])
  await client.query("select public.atithi_registration($1,'create',$2)",
    [owner,{property_id:hotel,details:{name:'Fixture',state:'Assam',locality:'Hill'}}])
  await client.query("update atithi_private.properties set status='published' where id=$1",[hotel])
  const other = pg.getPgClient()
  await other.connect()
  try {
    const candidate = randomUUID()
    const legacy = (await query('select atithi_private.legacy_property() as id')).rows[0].id
    await client.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())',[candidate,candidate+'@example.invalid'])
    const assignment = 'insert into atithi_private.property_memberships(property_id,user_id,role) values($1,$2,\'manager\')'
    const staffRace=await Promise.allSettled([client.query(assignment,[hotel,candidate]),other.query(assignment,[legacy,candidate])])
    assert.equal(staffRace.filter(r=>r.status==='fulfilled').length,1)
    assert.equal(staffRace.find(r=>r.status==='rejected').reason.code,'23505')
    await client.query("update atithi_private.property_memberships set status='removed',removed_at=clock_timestamp() where user_id=$1 and status='active'",[candidate])
    process.stdout.write('Concurrent staff assignment constraint passed\n')
    // Real team and registration RPCs must share the account lock, even across hotels.
    const secondHotel = randomUUID()
    const registration = 'select public.atithi_registration($1,$2,$3) result'
    const team = 'select public.atithi_team($1,$2,$3) result'
    await client.query(registration,[owner,'create',{property_id:secondHotel,details:{name:'Second fixture'}}])
    for (const mode of ['two accepts','create versus accept','owner draft first']) {
      const person = randomUUID(), draft = randomUUID()
      await client.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())',[person,person+'@example.invalid'])
      await client.query(`insert into auth.identities(user_id,provider_id,provider,identity_data)
        select id,id::text,'google',jsonb_build_object('email',email,'email_verified',true) from auth.users where id=$1`,[person])
      const invites = []
      for (const property_id of [hotel,secondHotel]) {
        await client.query(team,[owner,'invite',{property_id,email:person+'@example.invalid',role:'manager'}])
        const {rows} = await client.query('select id from atithi_private.property_invitations where property_id=$1 and email=$2',[property_id,person+'@example.invalid'])
        invites.push({property_id,invitation_id:rows[0].id})
      }
      const createDraft = connection => connection.query(registration,
        [person,'create',{property_id:draft,details:{name:'Contested draft'}}])
      let outcomes
      if (mode==='owner draft first') {
        await client.query('begin')
        try {
          const created = await createDraft(client)
          const waiting = Promise.allSettled([other.query(team,[person,'accept',invites[0]])])
          await client.query('commit')
          outcomes = [...await waiting,{status:'fulfilled',value:created}]
        } catch (error) {
          await client.query('rollback')
          throw error
        }
        assert.equal(outcomes[0].status,'rejected')
      } else {
        outcomes = await Promise.allSettled([
          client.query(team,[person,'accept',invites[0]]),
          mode==='two accepts' ? other.query(team,[person,'accept',invites[1]]) : createDraft(other)
        ])
      }
      assert.equal(outcomes.filter(r=>r.status==='fulfilled').length,1)
      const failed=outcomes.find(r=>r.status==='rejected')
      assert.ok(['PT403','PT409'].includes(failed.reason.code),failed.reason.message)
      const {rows:[profile]}=await client.query('select role,assigned_hotel_id from public.atithi_marketplace_account_profile($1)',[person])
      const {rows:[count]}=await client.query('select count(*)::int n from atithi_private.active_memberships where user_id=$1',[person])
      assert.equal(count.n,1)
      assert.equal(profile.role,outcomes[0].status==='fulfilled'||mode==='two accepts'?'staff':'owner')
      const {rowCount}=await client.query('select id from atithi_private.properties where id=$1',[draft])
      assert.equal(rowCount,profile.role==='owner'?1:0)
      const {rows:[pending]}=await client.query('select count(*)::int n from atithi_private.property_invitations where email=$1',[person+'@example.invalid'])
      assert.equal(pending.n,profile.role==='owner'?2:1)
      process.stdout.write('Atomic account '+mode+' passed\n')
    }

    const results = await Promise.allSettled([client,other].map(connection =>
      connection.query("select public.atithi_registration($1,'complete',$2)",
        [owner,{property_id:hotel,revision:1,details:{facilities:['Parking']}}])))
    assert.equal(results.filter(r=>r.status==='fulfilled').length,1)
    assert.equal(results.find(r=>r.status==='rejected').reason.code,'PT409')
    assert.equal((await client.query('select * from atithi_private.profile_milestones where property_id=$1',[hotel])).rowCount,1)
    process.stdout.write('Concurrent facilities save passed\n')
    const rpc = 'select public.atithi_property_inventory($1,$2,$3) as result'
    const stock = await client.query(rpc,[owner,hotel,{kind:'type',name:'Twin',beds:'2 singles',capacity:'2',rate:'2000',advance:'0'}])
    const type = stock.rows[0].result.types[0]
    const batches = await Promise.allSettled([client,other].map((connection,i)=>
      connection.query(rpc,[owner,hotel,{kind:'room',type_id:type.id,numbers:[String(101+i),'103'],active:true}])))
    assert.equal(batches.filter(r=>r.status==='fulfilled').length,1)
    assert.equal(batches.find(r=>r.status==='rejected').reason.code,'PT409')
    assert.equal((await client.query('select id from public.rooms where property_id=$1',[hotel])).rowCount,2)
    process.stdout.write('Concurrent overlapping room batches passed\n')
    const unit = (await client.query('select id from public.rooms where property_id=$1 limit 1',[hotel])).rows[0].id
    const conflicts = await Promise.allSettled([
      client.query(`select public.atithi_property_rates($1,$2,'maintenance',
        jsonb_build_object('arrival',current_date+5,'departure',current_date+7,'target',$3::uuid))`,[owner,hotel,unit]),
      other.query(`insert into public.bookings(property_id,room_id,is_fixture,guest_name,guest_email,guest_count,
        check_in,check_out,nightly_rate_inr,status) values($1,$2,true,'Fixture','stay@example.invalid',1,
        current_date+6,current_date+8,2000,'confirmed')`,[hotel,unit]),
    ])
    assert.equal(conflicts.filter(r=>r.status==='fulfilled').length,1)
    assert.ok(['PT409','23P01'].includes(conflicts.find(r=>r.status==='rejected').reason.code))
    assert.equal((await client.query('select id from atithi_private.room_allocations where room_id=$1',[unit])).rowCount,1)
    process.stdout.write('Concurrent maintenance and reservation passed\n')
    await client.query(`update atithi_private.properties set registration=registration||
      '{"policies":{"confirmation":"approval"}}' where id=$1`,[hotel])
    const first = randomUUID(), second = randomUUID()
    for (const person of [first,second]) {
      await client.query("insert into auth.users(id,email,email_confirmed_at) values ($1,$2,now())",[person,person+'@example.invalid'])
      await client.query(`insert into auth.identities(user_id,provider_id,provider,identity_data)
        select id,id::text,'google',jsonb_build_object('email',email,'email_verified',true) from auth.users where id=$1`,[person])
    }
    const stay = (await client.query(`select jsonb_build_object('slug',slug,'check_in',current_date+15,
      'check_out',current_date+17,'guests',2,'name','Fixture','phone','9999999999','requests','') as payload
      from atithi_private.properties where id=$1`,[hotel])).rows[0].payload
    stay.choices = Array(2).fill({type:type.id,adults:1,children:[],plan:{},servings:{}})
    const checkout = 'select public.atithi_checkout($1,$2,$3,$4) as result'
    const requests = await Promise.all([first,second].map(async guest=>{
      const quote = (await client.query(checkout,[guest,stay,null,null])).rows[0].result
      return [guest,stay,randomUUID(),quote.version]
    }))
    const holds = await Promise.allSettled([client,other].map((conn,i)=>conn.query(checkout,requests[i])))
    const winner = holds.findIndex(r=>r.status==='fulfilled')
    assert.equal(holds.filter(r=>r.status==='fulfilled').length,1)
    assert.equal(holds[1-winner].reason.code,'PT409')
    assert.deepEqual((await client.query(checkout,requests[winner])).rows,holds[winner].value.rows)
    assert.equal((await client.query('select id from atithi_private.reservations where property_id=$1',[hotel])).rowCount,1)
    assert.equal((await client.query('select id from atithi_private.room_allocations where reservation_id is not null and property_id=$1',[hotel])).rowCount,2)
    process.stdout.write('Atomic two-room race and replay passed\n')
    const booking=holds[winner].value.rows[0].result.id
    const decisions=await Promise.allSettled([client,other].map((conn,i)=>conn.query(
      'select public.atithi_payments($1,$2,$3)',[owner,i?'approve':'decline',{id:booking,hotel,reason:'Fixture'}])))
    assert.equal(decisions.filter(item=>item.status==='fulfilled').length,1)
    assert.equal(decisions.find(item=>item.status==='rejected').reason.code,'PT409')
    const final=(await client.query('select status from atithi_private.reservations where id=$1',[booking])).rows[0].status
    assert.ok(['confirmed','declined'].includes(final))
    assert.equal((await client.query('select id from atithi_private.room_allocations where reservation_id=$1',[booking])).rowCount,final==='confirmed'?2:0)
    process.stdout.write('Concurrent approval and decline passed\n')
    const desk='select public.atithi_front_desk($1,$2,$3,$4) as result'
    const view=(await client.query(desk,[owner,hotel,'read',{}])).rows[0].result
    const walk={source:'walk_in',name:'Fixture',phone:'9999999999',arrival:view.today,
      departure:new Date(Date.parse(view.today)+86400000).toISOString().slice(0,10),
      rooms:view.units.map(u=>({unit:u.id,price:'2000.00',adults:1,children:0}))}
    assert.equal(walk.rooms.length,2)
    const arrivals=await Promise.allSettled([client,other].map(conn=>conn.query(desk,
      [owner,hotel,'create',{...walk,request:randomUUID()}])))
    assert.equal(arrivals.filter(a=>a.status==='fulfilled').length,1)
    assert.equal(arrivals.find(a=>a.status==='rejected').reason.code,'PT409')
    const ref=arrivals.find(a=>a.status==='fulfilled').value.rows[0].result.id
    const receipts=await Promise.allSettled([client,other].map(conn=>conn.query(desk,
      [owner,hotel,'receipt',{id:ref,request:randomUUID(),amount:'4000.00',method:'cash'}])))
    assert.equal(receipts.filter(a=>a.status==='fulfilled').length,1)
    assert.equal(receipts.find(a=>a.status==='rejected').reason.code,'PT409')
    const latest=(await client.query(desk,[owner,hotel,'read',{}])).rows[0].result
    assert.equal(latest.present,2)
    assert.equal(latest.bookings.find(b=>b.id===ref).due,'0.00')
    const day=n=>new Date(Date.parse(view.today)+n*86400000).toISOString().slice(0,10)
    const future={...walk,source:'phone',arrival:day(60),departure:day(62),request:randomUUID(),rooms:walk.rooms.slice(0,1)}
    const futureId=(await client.query(desk,[owner,hotel,'create',future])).rows[0].result.id
    const targetRoom=walk.rooms[1].unit
    const competition=await Promise.allSettled([
      client.query("select public.atithi_calendar($1,$2,'move',$3)",[owner,hotel,
        {request:randomUUID(),id:futureId,line:1,from:walk.rooms[0].unit,target:targetRoom}]),
      other.query("select public.atithi_property_rates($1,$2,'maintenance',$3)",[owner,hotel,
        {arrival:day(61),departure:day(62),target:targetRoom}])])
    assert.equal(competition.filter(a=>a.status==='fulfilled').length,1)
    assert.equal(competition.find(a=>a.status==='rejected').reason.code,'PT409')
    assert.equal((await client.query('select room_id from atithi_private.room_allocations where reservation_id=$1',[futureId])).rows[0].room_id,
      competition[0].status==='fulfilled'?targetRoom:walk.rooms[0].unit)
    process.stdout.write('Concurrent move and maintenance passed\n')
    process.stdout.write('Concurrent walk-ins and competing receipts passed\n')
    const messages='select public.atithi_messages($1,$2,$3) as result'
    const slug=(await client.query('select slug from atithi_private.properties where id=$1',[hotel])).rows[0].slug
    const question={slug,message:'Breakfast?',request:randomUUID(),alternate:null}
    const inquiries=await Promise.all([client,other].map(conn=>conn.query(messages,[first,'ask',question])))
    const thread=inquiries[0].rows[0].result.id
    assert.equal(inquiries[1].rows[0].result.id,thread)
    const replies=await Promise.allSettled([client,other].map((conn,i)=>conn.query(messages,
      [owner,'answer',{hotel,id:thread,message:'At '+(8+i)}])))
    assert.equal(replies.filter(r=>r.status==='fulfilled').length,1)
    assert.equal(replies.find(r=>r.status==='rejected').reason.code,'PT409')
    assert.equal((await client.query("select id from atithi_private.alerts where question=$1 and audience='guest'",[thread])).rowCount,1)
    process.stdout.write('Concurrent inquiry retries and competing replies passed\n')
    await client.query('insert into atithi_private.operators values($1)',[owner])
    const revision=(await client.query('select revision from atithi_private.properties where id=$1',[hotel])).rows[0].revision
    const action={hotel,revision,reason:'Synthetic duplicate check',request:randomUUID()}
    const pauses=await Promise.all([client,other].map(conn=>conn.query(
      "select public.atithi_operations($1,'pause',$2) as result",[owner,action])))
    assert.deepEqual(pauses[0].rows,pauses[1].rows)
    assert.equal((await client.query('select actor from atithi_private.operator_events where request=$1',[action.request])).rowCount,1)
    process.stdout.write('Concurrent operator replay passed\n')
    const { verifyRelease } = await import('./release.mjs')
    await verifyRelease(client)
    process.stdout.write('Paid guest journey and provider recovery passed\n')
  } finally {
    await other.end()
  }
} finally {
  await client.end()
  await pg.stop()
  // Windows may briefly retain handles to the stopped disposable cluster.
  // Only remove the exact directory created above, with bounded retries.
  assert.equal(dirname(resolve(databaseDir)), resolve(tmpdir()))
  assert.ok(basename(databaseDir).startsWith('atithi-property-'))
  await rm(databaseDir, { recursive: true, force: true, maxRetries: 12, retryDelay: 250 })
}
