import test from 'node:test'
import { URLSearchParams } from 'node:url'
import assert from 'node:assert/strict'
import {marketplaceHandler} from '../supabase/functions/marketplace/handler.ts'

const candidate=(unit,capacity,total)=>({unit,type:'type-'+capacity,name:capacity+' beds',capacity,total,advance:'25.00'})
const listing={slug:'pine',name:'Pine Lodge',location:'Tenga',kind:'Lodge',facilities:['Wi-Fi','AC','Parking','Restaurant'],
  confirmation:'instant',cancellation:'flexible',deadline:'2099-01-01T00:00:00Z',breakfast:true,rank:1,cover:'private-path',
  candidates:[candidate('private-1',3,'4000.00'),candidate('private-2',2,'3300.00'),candidate('private-3',2,'3600.00')]}
const other={...listing,slug:'hill',name:'Hill',rank:2,facilities:[],deadline:null,kind:'Hotel',
  candidates:[candidate('secret',4,'1600.00'),candidate('another',1,'900.00')]}
const params={q:'Tenga',check_in:'2028-01-10',check_out:'2028-01-12',adults:'5',rooms:'2'}
const request=(rows,values,sign=async()=>new Map())=>marketplaceHandler({
  directory:async()=>({suggestions:[],recent:[]}),search:async()=>rows,sign,
})(new Request('https://example.invalid/marketplace?'+new URLSearchParams(values)))
const read=async(rows,extra={})=>(await request(rows,{...params,...extra})).json()
test('one cheapest exact offer per hotel, ranked by relevance or full stay total',async()=>{
  const rows=[other,listing]
  const result=await read(rows)
  assert.deepEqual(result.hotels.map(h=>h.slug),['pine','hill'])
  assert.equal(result.hotels[0].offer.total,'7300.00')
  assert.equal(result.hotels[0].offer.advance,'1825.00')
  assert.equal(result.hotels[0].offer.rooms.length,2)
  assert.equal((await read(rows,{sort:'low'})).hotels[0].slug,'hill')
  assert.equal((await read(rows,{sort:'high'})).hotels[0].slug,'pine')
  assert.doesNotMatch(JSON.stringify(result),/private|secret|another|candidates|unit/)
})
test('full stay bounds, amenities, confirmation, property and cancellation filters survive replay',async()=>{
  const rows=[listing,other]
  const filters={min:'7300',max:'7300.00',ac:'1',wifi:'1',parking:'1',restaurant:'1',breakfast:'1',instant:'1',free:'1',kind:'Lodge'}
  const first=await read(rows,filters)
  assert.equal(first.total,1)
  assert.deepEqual(await read(rows,filters),first)
  assert.equal((await read(rows,{max:'7299.99',free:'1'})).total,0)
  assert.equal((await read([{...listing,confirmation:'approval'}],{instant:'1'})).total,0)
  assert.equal((await read([{...listing,deadline:'2000-01-01'}],{free:'1'})).total,0)
})
test('valid combinations appear in search results and respect budget',async()=>{
  const doubles={...listing,candidates:['u1','u2','u3'].map(id=>candidate(id,2,'1000.00'))}
  const result=await read([doubles])
  assert.equal(result.total,1)
  assert.equal(result.hotels[0].offer.rooms.length,3)
  assert.equal((await read([doubles,other])).total,2)
  assert.equal((await read([doubles],{max:'2999'})).total,0)
  const split=JSON.stringify([{adults:4,children:[]},{adults:1,children:[]}])
  assert.equal((await read([listing],{split})).total,1)
})
test('invalid links and conflicting parameters fail closed',async()=>{
  for(const extra of [{q:''},{sort:'unknown'},{rooms:'6'},{ages:'18'},{split:'broken'},{min:'10',max:'5'},{caller_id:'test'},{page:'0'}]){
    assert.equal((await request([],{...params,...extra})).status,400)
  }
  const duplicate=new URLSearchParams(params)
  duplicate.append('q','another')
  assert.equal((await request([],duplicate)).status,400)
})
test('price sorting precedes pagination and missing image service preserves offers',async()=>{
  const rows=Array.from({length:12},(_,i)=>({...listing,slug:'lodge-'+String(i).padStart(2,'0')}))
  const response=await request(rows,{...params,page:'2'},async()=>{throw new Error('offline')})
  const data=await response.json()
  assert.equal(data.pages,2)
  assert.equal(data.hotels.length,2)
  assert.equal(data.hotels[0].slug,'lodge-10')
  assert.equal(data.hotels[0].photo,null)
})

test('ten adults receive a room combination without changing the search count',async()=>{
  const big={...listing,candidates:Array.from({length:5},(_,i)=>candidate('u'+i,2,'1000.00'))}
  const result=await read([big],{adults:'10',rooms:'1'})
  assert.equal(result.total,1)
  assert.equal(result.hotels[0].offer.rooms.length,5)
  assert.equal(result.hotels[0].offer.total,'5000.00')
})
test('age policy counts infants, extra adults and paid children and prices each assigned room',async()=>{
  const policy={max_adults:3,max_children:2,max_total:4,included_adults:1,free_through:5,adult_from:12,infants_allowed:true,extra_adult:'250.00',paid_child:'100.00'}
  const room={...candidate('u',4,'1000.00'),nights:2,policy}
  const hotel={...listing,candidates:[room]}
  const values={adults:'1',rooms:'1',children_ages:'[0,7,12]'}
  const result=await read([hotel],values)
  assert.equal(result.hotels[0].offer.total,'1700.00')
  assert.equal(result.hotels[0].offer.advance,'425.00')
  assert.equal((await read([{...hotel,candidates:[{...room,policy:{...policy,infants_allowed:false}}]}],values)).total,0)
  assert.equal((await read([{...hotel,candidates:[{...room,policy:{...policy,max_children:1}}]}],values)).total,0)
  assert.equal((await read([{...hotel,candidates:[{...room,policy:{...policy,max_adults:1}}]}],values)).total,0)
})
