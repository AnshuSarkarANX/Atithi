import test from 'node:test'
import assert from 'node:assert/strict'
import { selectionHandler } from '../supabase/functions/hotel-selection/handler.ts'

const path='https://example.invalid/hotel-selection?listing=pine&q=Tenga&check_in=2027-02-03&check_out=2027-02-05&adults=5&rooms=2'
const room=(type,capacity,total)=>({unit:'private-'+type,type,capacity,name:type,total,advance:'25.00'})
const listing={status:'published',name:'Pine',slug:'pine',cover:'private-cover',
  candidates:[room('Triple',3,'4000.00'),room('Double',2,'3000.00'),room('Family',4,'5200.00'),room('Single',1,'2100.00')],
  details:{Double:{beds:'Queen',photos:['private-room']}},meals:[
    {id:'rice',name:'Rice',category:'Dinner',price:'100.02'},{id:'soup',name:'Soup',category:'Dinner',price:'20.00'},
    {id:'toast',name:'Toast',category:'Breakfast',price:'40.00'}]}
const handler=selectionHandler({load:async()=>listing,sign:async(bucket,paths)=>new Map(paths.map(p=>[p,bucket+'-link']))})
const call=(choices,url=path)=>handler(new Request(url,choices?{method:'POST',body:JSON.stringify({choices})}:{}))
const first={type:'Family',adults:4,children:[],plan:{daily:{rice:2,toast:1},'2027-02-04':{toast:1}}}
const second={type:'Single',adults:1,children:[],plan:{daily:{rice:1}}}
test('hotel recommendation projects public types and galleries without physical identifiers',async()=>{
  const data=await (await call()).json()
  assert.deepEqual(data.choices.map(c=>c.adults),[3,2])
  assert.equal(data.types.find(t=>t.id==='Double').photos[0],'room-photos-link')
  assert.doesNotMatch(JSON.stringify(data),/private|candidates|unit/)
})
test('3+2 can change to 4+1 with independent nightly menus and per-room advance rounding',async()=>{
  const result=await (await call([first,second])).json()
  assert.equal(result.lines[0].meals,'280.04')
  assert.equal(result.lines[1].meals,'200.04')
  assert.equal(result.total,'7780.08')
  assert.equal(result.advance,'1945.02')
  assert.equal(result.balance,'5835.06')
  const empty=await (await call([{...first,plan:{...first.plan,'2027-02-04':{}}},second])).json()
  assert.equal(empty.meals,'440.08')
})
test('invalid dates, quantities, duplicate categories, forged price and overcapacity fail without losing other choices',async()=>{
  for(const plan of [{'2027-02-05':{rice:1}},{'2027-02-02':{}},{daily:{rice:1,soup:1}},{daily:{rice:0}},{daily:{toast:1.5}}]){
    assert.equal((await call([{...first,plan},second])).status,400)
  }
  assert.equal((await call([{...first,type:'Triple'},second])).status,400)
  assert.equal((await call([{...first,price:0},second])).status,400)
  assert.equal((await call([first,{...second,type:'Family'}])).status,409)
  assert.equal((await call([{...first,plan:{daily:{inactive:1}}},second])).status,409)
  assert.equal((await call([first,second])).status,200)
})
test('specific split can change but party totals and child ages stay fixed',async()=>{
  const url=path.replace('adults=5','adults=4')+'&ages=6&split='+encodeURIComponent(JSON.stringify([{adults:2,children:[6]},{adults:2,children:[]}]))
  assert.equal((await call([{...first,adults:3,children:[6]},second],url)).status,200)
  assert.equal((await call([{...first,adults:3,children:[5]},second],url)).status,400)
})
test('paused hotel exposes its state only and rejects selection refresh',async()=>{
  const closed=selectionHandler({load:async()=>({status:'paused'})})
  assert.deepEqual(await (await closed(new Request(path))).json(),{status:'paused'})
  assert.equal((await closed(new Request(path,{method:'POST'}))).status,409)
})
test('selection preserves requested room type and prices age charges plus selected meals',async()=>{
  const policy={max_adults:3,max_children:2,max_total:4,included_adults:1,free_through:5,adult_from:12,infants_allowed:true,extra_adult:'250.00',paid_child:'100.00'}
  const family={...room('Family',4,'1000.00'),policy,nights:2}
  const run=selectionHandler({load:async()=>({...listing,candidates:[family,room('Other',4,'900.00')]}),sign:async()=>new Map()})
  const group={adults:1,children:[0,7,12]}
  const url=path.replace('adults=5&rooms=2','adults=1&rooms=1')+'&ages=0,7,12&split='+encodeURIComponent(JSON.stringify([group]))+'&room_types='+encodeURIComponent(JSON.stringify(['Family']))
  const data=await (await run(new Request(url))).json()
  assert.equal(data.choices[0].type,'Family')
  const response=await run(new Request(url,{method:'POST',body:JSON.stringify({choices:[{...group,type:'Family',plan:{daily:{toast:1}}}]})}))
  assert.equal(response.status,200)
  const estimate=await response.json()
  assert.equal(estimate.total,'1780.00')
  assert.equal(estimate.advance,'445.00')
})
test('room assignment errors identify missing and extra guests including unmatched ages',async()=>{
  const url=path.replace('adults=5','adults=4')+'&ages=0,7'
  const missing=await call([{...first,adults:2,children:[0]},second],url)
  assert.equal(missing.status,400)
  assert.match((await missing.json()).error,/still need to fit 1 adult and 1 child/i)
  const extra=await call([{...first,adults:4,children:[0,7]},second],url)
  assert.equal(extra.status,400)
  assert.match((await extra.json()).error,/Remove 1 adult/i)
  const wrongAge=await call([{...first,adults:3,children:[0,8]},second],url)
  assert.equal(wrongAge.status,400)
  assert.match((await wrongAge.json()).error,/fit 1 child.*Remove 1 child/i)
})
test('child meal policy charges each guest per night and rejects partial quantities',async()=>{
  const policy={free_through:5,adult_from:12,child_percent:50}
  const run=selectionHandler({load:async()=>({...listing,meal_policy:policy,candidates:[room('Family',4,'2500.00')]}),sign:async()=>new Map()})
  const url=path.replace('adults=5&rooms=2','adults=2&rooms=1').replace('2027-02-05','2027-02-08')+'&ages=2,7'
  const input={type:'Family',adults:2,children:[2,7],plan:{daily:{rice:4}}}
  const response=await run(new Request(url,{method:'POST',body:JSON.stringify({choices:[input]})}))
  assert.equal(response.status,200)
  const estimate=await response.json()
  assert.equal(estimate.meals,'1250.25')
  assert.equal(estimate.total,'3750.25')
  assert.equal(estimate.advance,'937.56')
  const invalid=await run(new Request(url,{method:'POST',body:JSON.stringify({choices:[{...input,plan:{daily:{rice:1}}}]})}))
  assert.equal(invalid.status,400)
  assert.match((await invalid.json()).error,/every guest/)
})
