export type Group = { adults:number; children:number[] }
export type Party = Group & { rooms:number; split?:Group[] }
export type Candidate = { unit:string; type:string; name:string; capacity:number; total:string; advance:string }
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
