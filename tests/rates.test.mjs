import test from 'node:test'
import assert from 'node:assert/strict'
import { matchRooms, alternativeCount } from '../supabase/functions/_shared/room-match.ts'
import { parseParty, ratesHandler } from '../supabase/functions/property-rates/handler.ts'

const party={adults:5,children:[],rooms:2}
const room=(type,capacity,total,unit=type)=>({unit,type,capacity,name:type,total:String(total),advance:'25.00'})
const options=[room('Triple',3,2400),room('Double',2,1500),room('Family',4,3200),room('Single',1,900),room('Suite',5,1000)]
test('five adults get exactly two rooms at cheapest full stay cost',()=>{
  const offer=matchRooms(options,party)
  assert.equal(offer.total,'1900.00')
  assert.deepEqual(offer.rooms.map(r=>r.adults),[4,1])
  const standard=matchRooms(options.slice(0,4),party)
  assert.equal(standard.total,'3900.00')
  assert.equal(standard.advance,'975.00')
  assert.deepEqual(standard.rooms.map(r=>r.adults),[3,2])
  assert.ok(standard.rooms.every(r=>!('unit' in r)))
  const doubles=['a','b','c'].map(id=>room('Double',2,900,id))
  assert.equal(matchRooms(doubles,party),null)
  assert.equal(alternativeCount(doubles,party),3)
  assert.equal(matchRooms([room('suite',5,1)],party),null)
})
test('exact groups honour individual child ages and adult counts even when cheaper combinations exist',()=>{
  const split=[{adults:1,children:[]},{adults:2,children:[0,17]}]
  const request=parseParty({rooms:2,adults:3,children:[17,0],split})
  const result=matchRooms(options.slice(0,4),request)
  assert.equal(result.total,'4100.00')
  assert.deepEqual(result.rooms.map(({adults,children})=>({adults,children})),split)
  assert.equal(matchRooms(options.slice(0,2),request),null)
  assert.throws(()=>parseParty({...request,children:[1,17]}))
  assert.throws(()=>parseParty({...party,adults:1}))
  assert.throws(()=>parseParty({...party,children:[18]}))
})
test('break ties by capacity then stable identifiers, round advance per room',()=>{
  const rooms=[room('a',4,'10.02'),room('b',3,'10.02'),room('c',2,'10.02'),room('d',2,'10.02')]
  const result=matchRooms(rooms,party)
  assert.deepEqual(result.rooms.map(r=>r.type),['b','c'])
  assert.equal(result.advance,'5.02')
  assert.deepEqual(matchRooms(rooms.reverse(),party),result)
})
test('matcher agrees with exhaustive subsets on small mixed inventories',()=>{
  for(let seed=1;seed<=80;seed++) {
    const inventory=Array.from({length:7},(_,i)=>room('type'+i,1+(seed*(i+3)+i)%5,(seed*i+7)%11))
    const request={rooms:1+seed%4,adults:4+seed%6,children:[2,4]}
    const sets=Array.from({length:128},(_,mask)=>inventory.filter((_,i)=>mask&(1<<i)))
    const valid=sets.filter(set=>set.length===request.rooms&&set.reduce((s,r)=>s+r.capacity,0)>=request.adults+2)
    const expected=Math.min(...valid.map(set=>set.reduce((s,r)=>s+Number(r.total),0)))
    const result=matchRooms(inventory,request)
    assert.equal(result?Number(result.total):Infinity,expected)
    if(result){
      assert.equal(result.rooms.reduce((s,r)=>s+r.adults,0),request.adults)
      assert.deepEqual(result.rooms.flatMap(r=>r.children),request.children)
      assert.ok(result.rooms.every(r=>r.adults>=1&&r.adults+r.children.length<=r.capacity))
    }
  }
})
test('rate handler scopes preview, strips physical units and refuses forged or malformed writes',async()=>{
  const hotel='10000000-0000-4000-8000-000000000001'
  const handler=ratesHandler(async t=>t==='ok'?{id:'verified'}:null,async(caller,id)=>{
    assert.equal(caller,'verified')
    assert.equal(id,hotel)
    return {property_id:id,candidates:options}
  })
  const call=(body,token='ok')=>handler(new Request('https://example.invalid/rates?property_id='+hotel,{
    method:'POST',headers:{authorization:'Bearer '+token},body:JSON.stringify(body),
  }))
  const dates={arrival:'2027-01-01',departure:'2027-01-03'}
  const preview={action:'preview',...dates,party}
  const data=await (await call(preview)).json()
  assert.equal(data.offer.total,'1900.00')
  assert.equal(data.candidates,undefined)
  assert.equal((await call(preview,'expired')).status,401)
  for(const body of [{...preview,caller_id:hotel},{...preview,arrival:dates.departure},
    {...dates,action:'rate',target:hotel,amount:'3.456'},{...dates,action:'maintenance',target:'wrong'}])
    assert.equal((await call(body)).status,400)
})
