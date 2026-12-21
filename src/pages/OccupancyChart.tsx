import { useState } from 'react'
import { Chart as ChartJS,ArcElement,CategoryScale,LinearScale,LineElement,PointElement,Tooltip,type ChartOptions } from 'chart.js'
import { Doughnut,Line } from 'react-chartjs-2'
import type { OccupancyDay } from '@/api/team'
import { occupancyBand,occupancyLabel,occupancyRate } from '@/lib/occupancy'

ChartJS.register(ArcElement,CategoryScale,LinearScale,LineElement,PointElement,Tooltip)
const colors={green:'#21644b',yellow:'#a47a13',red:'#aa3c35',neutral:'#a4aaa1'}
const shortDate=new Intl.DateTimeFormat('en-IN',{day:'numeric',month:'short',timeZone:'UTC'})
const fullDate=new Intl.DateTimeFormat('en-IN',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'})

function recentDays(days:OccupancyDay[],months:number) {
  if(!days.length)return days
  const boundary=new Date(days.at(-1)!.day+'T00:00:00Z')
  boundary.setUTCDate(boundary.getUTCDate()+1)
  const date=boundary.getUTCDate()
  boundary.setUTCDate(1)
  boundary.setUTCMonth(boundary.getUTCMonth()-months)
  const lastDate=new Date(Date.UTC(boundary.getUTCFullYear(),boundary.getUTCMonth()+1,0)).getUTCDate()
  boundary.setUTCDate(Math.min(date,lastDate))
  const cutoff=boundary.toISOString().slice(0,10)
  return days.filter(point=>point.day>=cutoff)
}

type Props={days:OccupancyDay[];occupied:number|undefined;operational:number|undefined;compact?:boolean;selectedDates?:boolean}
export function OccupancyChart({days,occupied,operational,compact=false,selectedDates=false}:Props) {
  const [months,setMonths]=useState(()=>window.matchMedia('(min-width: 48rem)').matches?12:6)
  const points=selectedDates?days:recentDays(days,compact?3:months)
  const color=colors[occupancyBand(occupied,operational)]
  const data={
    labels:points.map(point=>shortDate.format(new Date(point.day+'T00:00:00Z'))),
    datasets:[{label:'Occupancy',data:points.map(point=>point.observed===false?null:occupancyRate(point.used,point.capacity)),
      borderColor:color,backgroundColor:color,pointBackgroundColor:color,borderWidth:2,
      tension:0.35,cubicInterpolationMode:'monotone' as const,
      borderCapStyle:'round' as const,borderJoinStyle:'round' as const,
      spanGaps:false,pointRadius:points.length>31?0:2,pointHoverRadius:4,pointHitRadius:8}],
  }
  const options:ChartOptions<'line'>={
    responsive:true,maintainAspectRatio:false,animation:false,
    interaction:{mode:'index',intersect:false},
    plugins:{tooltip:{callbacks:{title:items=>fullDate.format(new Date(points[items[0].dataIndex].day+'T00:00:00Z')),
      label:item=>{const point=points[item.dataIndex];return occupancyLabel(point.used,point.capacity)+' ('+point.used+' / '+point.capacity+' rooms)'},
      afterLabel:item=>points[item.dataIndex].partial?'Some hotels lack historical records.':''}}},
    scales:{x:{display:!compact,grid:{display:false},ticks:{maxTicksLimit:6,maxRotation:0,autoSkip:true}},
      y:{display:!compact,min:0,suggestedMax:100,grid:{color:'#c6cec1'},ticks:{stepSize:25,callback:value=>value+'%'}}},
  }
  const hasData=points.some(point=>point.observed!==false&&point.capacity>0)
  return <figure className={'occupancy-chart'+(compact?' occupancy-compact':'')}>
    {!compact&&<div className="occupancy-chart-heading"><figcaption>{selectedDates?'Occupancy for selected dates':'Daily occupancy'}</figcaption>
      {!selectedDates&&<label className="occupancy-range">Period
        <select value={months} onChange={event=>setMonths(Number(event.target.value))}>
          <option value={6}>6 months</option><option value={12}>1 year</option>
        </select>
      </label>}
    </div>}
    {hasData?<div className="occupancy-canvas"><Line data={data} options={options} role="img"
      aria-label={compact?'Last three months daily occupancy trend':'Daily occupancy line chart'}/></div>:
      <p className="occupancy-empty">Historical occupancy unavailable.</p>}
    {compact&&<p className="occupancy-compact-label">Last 3 months</p>}
    {!compact&&!selectedDates&&<>
      <p className="occupancy-note">Each point represents one completed night. Historical capacity is estimated from current inventory and recorded maintenance. Missing dates stay blank. {points.some(point=>point.partial)&&' * Some hotels lack historical records on that date.'}</p>
      <details className="occupancy-data"><summary>Daily figures</summary>
        <div className="occupancy-data-scroll"><table><thead><tr><th>Date</th><th>Occupied rooms</th><th>Capacity</th><th>Occupancy</th></tr></thead><tbody>
          {points.map(point=><tr key={point.day}><td>{fullDate.format(new Date(point.day+'T00:00:00Z'))}</td>
            <td>{point.observed===false?'—':point.used}</td><td>{point.observed===false?'—':point.capacity}</td>
            <td>{point.observed===false?'Unavailable':occupancyLabel(point.used,point.capacity)}{point.partial?' *':''}</td></tr>)}
        </tbody></table></div>
      </details>
    </>}
  </figure>
}

export function CapacityPie({title,used,capacity,unit,compact=false}:{title:string;used:number|undefined;capacity:number|undefined;unit:string;compact?:boolean}) {
  const available=used!=null&&capacity!=null&&capacity>0
  const color=colors[occupancyBand(used,capacity)]
  const remaining=available?Math.max(capacity-used,0):0
  const data={labels:[unit==='Rooms'?'Rooms occupied':'Guests present','Remaining capacity'],datasets:[{data:available?[used,remaining]:[0,1],
    backgroundColor:[color,'#e8e4d8'],borderWidth:0}]}
  const options:ChartOptions<'doughnut'>={responsive:true,maintainAspectRatio:false,animation:false,cutout:'68%',
    plugins:{tooltip:{enabled:available}}}
  return <figure className={compact?"capacity-pie capacity-pie-compact":"capacity-pie"}>
    <figcaption className={compact?"sr-only":undefined}>{title}</figcaption>
    <div className="capacity-pie-ring"><Doughnut data={data} options={options} role="img" aria-label={title}/>
      <strong>{compact?`${used??'—'} / ${capacity??'—'}`:occupancyLabel(used,capacity)}</strong></div>
    {!compact&&<><p><strong>{used??'—'} / {capacity??'—'}</strong> {unit.toLowerCase()}</p>
      <p>{available&&used>capacity?used-capacity+' above capacity':available?remaining+' remaining':'Capacity unavailable'}</p></>}
  </figure>
}

export function HotelLiveCharts({present,guestCapacity,occupied,operational}:{present:number|undefined;guestCapacity:number|undefined;occupied:number|undefined;operational:number|undefined}) {
  return <section className="hotel-live-charts"><h2>Current capacity</h2>
    <div className="capacity-pies">
      <CapacityPie title="Guests present / capacity" used={present} capacity={guestCapacity} unit="Guests"/>
      <CapacityPie title="Rooms occupied / capacity" used={occupied} capacity={operational} unit="Rooms"/>
    </div>
  </section>
}
