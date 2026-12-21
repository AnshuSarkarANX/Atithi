export function occupancyRate(used:number|undefined,capacity:number|undefined):number|null {
  if(used==null||capacity==null||!Number.isFinite(used)||!Number.isFinite(capacity)||used<0||capacity<=0)return null
  return used*100/capacity
}

export function occupancyBand(used:number|undefined,capacity:number|undefined) {
  const rate=occupancyRate(used,capacity)
  return rate===null?'neutral':rate>=70?'green':rate>=40?'yellow':'red'
}

export function occupancyLabel(used:number|undefined,capacity:number|undefined) {
  const rate=occupancyRate(used,capacity)
  return rate===null?'Unavailable':rate.toLocaleString('en-IN',{maximumFractionDigits:1})+'%'
}
