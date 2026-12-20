export type Group = { adults:number; children:number[] }
export function partyAssignmentMessages(party:Group,groups:Group[]) {
  const adultDifference=party.adults-groups.reduce((sum,group)=>sum+group.adults,0)
  const childDifference=new Map<number,number>()
  for(const age of party.children)childDifference.set(age,(childDifference.get(age)??0)+1)
  for(const age of groups.flatMap(group=>group.children))
    childDifference.set(age,(childDifference.get(age)??0)-1)
  function describe(adults:number,children:number) {
    const labels=[]
    if(adults)labels.push(adults+' adult'+(adults===1?'':'s'))
    if(children)labels.push(children+' child'+(children===1?'':'ren'))
    return labels.join(' and ')
  }
  const missing=[...childDifference.values()].reduce((sum,n)=>sum+Math.max(n,0),0)
  const extra=[...childDifference.values()].reduce((sum,n)=>sum+Math.max(-n,0),0)
  const result:string[]=[]
  if(adultDifference>0||missing)result.push('You still need to fit '+describe(Math.max(adultDifference,0),missing)+'.')
  if(adultDifference<0||extra)result.push('Too many guests assigned. Remove '+describe(Math.max(-adultDifference,0),extra)+'.')
  return result
}
export type Party = Group & { rooms:number; split?:Group[] }
export type ChildPolicy = { max_adults:number;max_children:number;max_total:number;included_adults:number;free_through:number;adult_from:number;infants_allowed:boolean;extra_adult:string;paid_child:string }
export type Candidate = { unit:string; type:string; name:string; capacity:number; total:string; advance:string; nights?:number; policy?:ChildPolicy|null }
type Choice = { cost:bigint; capacity:number; selected:Candidate[]; tie:string }

export const scaled = (value:string) => {
  const [whole,fraction=''] = value.split('.')
  return BigInt(whole)*100n + BigInt(fraction.padEnd(2,'0'))
}
export const decimal = (value:bigint) => String(value/100n)+'.'+String(value%100n).padStart(2,'0')
const size = (g:Group) => g.adults+g.children.length
const identity = (c:Candidate) => c.type+'/'+c.unit
function better(a:Choice,b?:Choice) {
  if(!b || a.cost!==b.cost) return !b || a.cost<b.cost
  if(a.capacity!==b.capacity) return a.capacity<b.capacity
  return a.tie<b.tie
}

// Candidates are already filtered to a single property and the entire stay.
// Sorting both sides by capacity makes exact group assignment a monotone match.
export function matchRooms(candidates:Candidate[],party:Party) {
  if(candidates.some(room=>room.policy)) return matchPricedRooms(candidates,party)
  const count=party.rooms
  const people=size(party)
  if(candidates.length<count) return null
  const groups=party.split?.map((group,index)=>({group,index})).sort((a,b)=>size(a.group)-size(b.group))
  const ordered=[...candidates].sort((a,b)=>a.capacity-b.capacity || identity(a).localeCompare(identity(b)))
  // For automatic splits retain the best subset for each count and usable capacity.
  // For prescribed splits each prefix already satisfies its assigned groups.
  const dp=Array.from({length:count+1},()=>new Map<number,Choice>())
  dp[0].set(0,{cost:0n,capacity:0,selected:[],tie:''})
  const seen=new Map<string,number>()
  for(const room of ordered) {
    const used=seen.get(room.type)??0
    if(used>=count) continue
    seen.set(room.type,used+1)
    const cost=scaled(room.total)
    for(let n=count;n>=1;n--) {
      if(groups && room.capacity<size(groups[n-1].group)) continue
      for(const prev of dp[n-1].values()) {
        const capacity=prev.capacity+room.capacity
        const key=groups?0:Math.min(people,capacity)
        const selected=[...prev.selected,room]
        const next={capacity,cost:prev.cost+cost,selected,tie:selected.map(identity).sort().join('|')}
        if(better(next,dp[n].get(key))) dp[n].set(key,next)
      }
    }
  }
  const choice=dp[count].get(groups?0:people)
  if(!choice) return null
  let adults=party.adults-count
  let child=0
  let advance=0n
  const rooms=choice.selected.map((room,i)=>{
    const index=groups?.[i].index??(count-i-1)
    const deposit=(scaled(room.total)*scaled(room.advance)+5000n)/10000n
    advance+=deposit
    return {index,type:room.type,name:room.name,capacity:room.capacity,total:room.total,advance:decimal(deposit)}
  }).sort((a,b)=>a.index-b.index).map((room,i)=>{
    const extra=Math.min(adults,room.capacity-1)
    adults-=extra
    const children=party.children.slice(child,child+room.capacity-extra-1)
    child+=children.length
    return {...room,...(party.split?.[i]??{adults:1+extra,children})}
  })
  return {rooms,total:decimal(choice.cost),advance:decimal(advance)}
}

// Return a separate count suggestion only if the party can actually fit.
export function alternativeCount(candidates:Candidate[],party:Party) {
  const capacities=candidates.map(r=>r.capacity).sort((a,b)=>b-a)
  let places=0
  for(let i=0;i<Math.min(capacities.length,party.adults);i++) {
    places+=capacities[i]
    if(places>=size(party)) {
      const nearest=Math.max(i+1,Math.min(party.rooms,capacities.length))
      return nearest===party.rooms?null:nearest
    }
  }
  return null
}

export function priceGroup(room:Candidate,group:Group):bigint|null {
  const people=size(group),policy=room.policy
  if(people>room.capacity)return null
  if(!policy)return scaled(room.total)
  if(!policy.infants_allowed&&group.children.includes(0))return null
  const adults=group.adults+group.children.filter(age=>age>=policy.adult_from).length
  const children=group.children.length-(adults-group.adults)
  if(adults>policy.max_adults||children>policy.max_children||people>policy.max_total)return null
  const paid=group.children.filter(age=>age>policy.free_through&&age<policy.adult_from).length
  return scaled(room.total)+BigInt(room.nights??1)*(BigInt(Math.max(0,adults-policy.included_adults))*scaled(policy.extra_adult)+BigInt(paid)*scaled(policy.paid_child))
}

function matchPricedRooms(candidates:Candidate[],party:Party) {
  const ordered=[...candidates].sort((a,b)=>identity(a).localeCompare(identity(b)))
  const distinct=new Map<string,number>()
  const rooms=ordered.filter(room=>{
    const n=distinct.get(room.type)??0
    distinct.set(room.type,n+1)
    return n<party.rooms
  })
  type Line={room:Candidate;group:Group;cost:bigint;index:number}
  type Allocation={cost:bigint;lines:Line[]}
  const memo=new Map<string,Allocation|null>()
  const all=(1<<(party.split?.length??party.children.length))-1
  const capacity=Array.from({length:rooms.length+1},()=>Array<number>(party.rooms+1).fill(0))
  for(let start=rooms.length-1;start>=0;start--){
    const room=rooms[start]
    const seats=Math.min(room.capacity,room.policy?.max_total??room.capacity)
    for(let count=1;count<=party.rooms;count++)
      capacity[start][count]=Math.max(capacity[start+1][count],seats+capacity[start+1][count-1])
  }
  function solve(start:number,left:number,adults:number,mask:number):Allocation|null {
    if(!left)return adults===0&&mask===0?{cost:0n,lines:[]}:null
    if(rooms.length-start<left||adults<left)return null
    const children=party.split?party.split.reduce((n,group,i)=>n+((mask&(1<<i))?group.children.length:0),0):
      party.children.reduce((n,_,i)=>n+((mask&(1<<i))?1:0),0)
    if(adults+children>capacity[start][left])return null
    const key=[start,left,adults,mask].join(':')
    if(memo.has(key))return memo.get(key)!
    let best:Allocation|null=null
    const room=rooms[start]
    function consider(group:Group,nextMask:number,index:number) {
      const cost=priceGroup(room,group)
      if(cost===null)return
      const tail=solve(start+1,left-1,adults-group.adults,nextMask)
      if(tail&&(!best||cost+tail.cost<best.cost))best={cost:cost+tail.cost,lines:[{room,group,cost,index},...tail.lines]}
    }
    if(party.split){
      for(let i=0;i<party.split.length;i++)if(mask&(1<<i))consider(party.split[i],mask^(1<<i),i)
    }else{
      const seen=new Set<string>()
      for(let subset=mask;;subset=(subset-1)&mask){
        const children=party.children.filter((_,i)=>subset&(1<<i))
        const signature=[...children].sort((a,b)=>a-b).join(',')
        if(!seen.has(signature)){
          seen.add(signature)
          for(let n=1;n<=Math.min(adults-left+1,room.capacity-children.length);n++)
            consider({adults:n,children},mask^subset,party.rooms-left)
        }
        if(!subset)break
      }
    }
    if(rooms.length-start>left){
      const skipped=solve(start+1,left,adults,mask)
      if(skipped&&(!best||skipped.cost<(best as Allocation).cost))best=skipped
    }
    memo.set(key,best)
    return best
  }
  const result=solve(0,party.rooms,party.adults,all)
  if(!result)return null
  let advance=0n
  const output=result.lines.map(({room,group,cost,index})=>{
    const deposit=(cost*scaled(room.advance)+5000n)/10000n
    advance+=deposit
    return {index,type:room.type,name:room.name,capacity:room.capacity,total:decimal(cost),advance:decimal(deposit),...group}
  }).sort((a,b)=>a.index-b.index)
  return {rooms:output,total:decimal(result.cost),advance:decimal(advance)}
}
