import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { animate } from "motion";
import { validDate } from "@/lib/stay";
import { useAnchoredDialog } from "@/lib/useAnchoredDialog";

const monthFormat = new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });
const shortFormat = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
const fullFormat = new Intl.DateTimeFormat("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const asDate = (value: string) => new Date(value + "T00:00:00Z");
const isoDate = (value: Date) => value.toISOString().slice(0, 10);
const firstOfMonth = (day: string) => day.slice(0, 7) + "-01";
const mobileQuery = "(max-width: 43.99rem)";
const monthDragScale = 0.45;
const monthSettleDuration = 0.68;

function moveMonth(month: string, amount: number) {
  const date = asDate(month);
  date.setUTCMonth(date.getUTCMonth() + amount);
  return isoDate(date);
}

function moveDay(day: string, amount: number) {
  const date = asDate(day);
  date.setUTCDate(date.getUTCDate() + amount);
  return isoDate(date);
}

function lastDay(month: string) {
  return moveDay(moveMonth(month, 1), -1);
}

function monthDistance(from: string, to: string) {
  const a=asDate(from), b=asDate(to);
  return (b.getUTCFullYear()-a.getUTCFullYear())*12+b.getUTCMonth()-a.getUTCMonth();
}

function displayRange(arrival: string, departure: string) {
  if (!validDate(arrival) || !validDate(departure)) return "Check-in – Check-out";
  const format = arrival.slice(0, 4) === departure.slice(0, 4) ? shortFormat :
    new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  return format.format(asDate(arrival)) + " – " + format.format(asDate(departure));
}

export function DateRangePicker({ arrival, departure, today, home, onChange }: {
  arrival: string;
  departure: string;
  today: string;
  home: boolean;
  onChange: (arrival: string, departure: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [start, setStart] = useState(arrival);
  const [end, setEnd] = useState(departure);
  const [choosingEnd, setChoosingEnd] = useState(false);
  const [month, setMonth] = useState(firstOfMonth(today));
  const [mobile,setMobile]=useState(()=>window.matchMedia(mobileQuery).matches);
  const [mobileMonths,setMobileMonths]=useState({ first:firstOfMonth(today), count:2 });
  const [focused, setFocused] = useState(today);
  const focusRequested = useRef(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const scrollArea=useRef<HTMLDivElement>(null);
  const bottom=useRef<HTMLDivElement>(null);
  const previousDesktopMonth=useRef<string|null>(null);
  const prependAnchor=useRef<{height:number;top:number}|null>(null);
  const secondMonth = moveMonth(month, 1);
  const earliestMonth = firstOfMonth(today);
  const rangeReady = validDate(start) && validDate(end) && start >= today && end > start;

  const mobileLast=moveMonth(mobileMonths.first,mobileMonths.count-1);
  useAnchoredDialog(open, dialog, trigger, home, 640, "start", 290, true);
  useEffect(()=>{
    const media=window.matchMedia(mobileQuery);
    const change=(event:MediaQueryListEvent)=>{
      setMobile(event.matches);
      if(!open)return;
      const target=firstOfMonth(focused);
      if(event.matches){
        setMobileMonths(previous=>{
          if(target>=previous.first&&target<=moveMonth(previous.first,previous.count-1))return previous;
          return {first:target,count:2};
        });
      }else{
        setMonth(previous=>target>=previous&&target<=moveMonth(previous,1)?previous:target);
      }
      focusRequested.current=true;
    };
    media.addEventListener("change",change);
    return ()=>media.removeEventListener("change",change);
  },[focused,open]);

  // Retain the visible month when earlier months are inserted above it.
  useLayoutEffect(()=>{
    if(prependAnchor.current&&scrollArea.current){
      const {height,top}=prependAnchor.current;
      scrollArea.current.scrollTop=top+scrollArea.current.scrollHeight-height;
      prependAnchor.current=null;
    }
  },[mobileMonths]);

  useEffect(()=>{
    if(!open||!mobile||!scrollArea.current||!bottom.current)return;
    const area=scrollArea.current;
    const monthHeights=[...area.querySelectorAll<HTMLElement>(".range-month")].map(element=>element.offsetHeight);
    const gap=Number.parseFloat(getComputedStyle(area).rowGap)||0;
    const lookahead=2*(Math.max(...monthHeights,300)+gap);
    const observer=new IntersectionObserver(entries=>{
      if(entries.some(entry=>entry.isIntersecting))
        setMobileMonths(previous=>({...previous,count:previous.count+2}));
    },{root:area,rootMargin:"0px 0px "+lookahead+"px 0px"});
    observer.observe(bottom.current);
    return ()=>observer.disconnect();
  },[open,mobile,mobileMonths.count]);

  // Limit touch momentum to the adjacent month and ease into its starting position.
  useEffect(()=>{
    const area=scrollArea.current;
    if(!open||!mobile||!area)return;
    let gesture:{y:number;top:number;previous:number;next:number;dragging:boolean;distance:number}|null=null;
    let animation:ReturnType<typeof animate>|null=null;
    let lastWheel=-Infinity;

    const stopSettling=()=>{
      animation?.stop();
      animation=null;
      delete area.dataset.dragging;
    };
    const settle=(target:number)=>{
      const from=area.scrollTop;
      area.dataset.dragging="true";
      if(window.matchMedia("(prefers-reduced-motion: reduce)").matches||Math.abs(target-from)<1){
        area.scrollTop=target;
        stopSettling();
        return;
      }
      animation=animate(from,target,{
        type:"tween",duration:monthSettleDuration,ease:[0.25,0.55,0.35,1],
        onUpdate:value=>{area.scrollTop=value},
        onComplete:()=>{
          area.scrollTop=target;
          animation=null;
          delete area.dataset.dragging;
        },
      });
    };

    const monthStops=()=>{
      const top=area.scrollTop;
      const bounds=area.getBoundingClientRect();
      const positions=[...area.querySelectorAll<HTMLElement>(".range-month")]
        .map(element=>element.getBoundingClientRect().top-bounds.top+top);
      const nearest=positions.reduce((best,position,index)=>
        Math.abs(position-top)<Math.abs(positions[best]-top)?index:best,0);
      return {top,previous:Math.min(top,positions[nearest-1]??0),next:Math.max(top,positions[nearest+1]??top)};
    };
    const begin=(event:TouchEvent)=>{
      if(event.touches.length!==1)return;
      if(animation)stopSettling();
      gesture={y:event.touches[0].clientY,...monthStops(),dragging:false,distance:0};
    };
    const drag=(event:TouchEvent)=>{
      if(!gesture||event.touches.length!==1)return;
      gesture.distance=gesture.y-event.touches[0].clientY;
      if(!gesture.dragging&&Math.abs(gesture.distance)<8)return;
      if(!event.cancelable)return;
      event.preventDefault();
      gesture.dragging=true;
      area.dataset.dragging="true";
      area.scrollTop=Math.max(gesture.previous,Math.min(gesture.next,gesture.top+gesture.distance*monthDragScale));
    };
    const finish=(event:TouchEvent)=>{
      if(gesture?.dragging){
        const distance=event.type==="touchcancel"?0:gesture.distance;
        const target=distance>40?gesture.next:distance< -40?gesture.previous:gesture.top;
        settle(target);
      }
      gesture=null;
    };
    // Treat a burst of wheel/trackpad events as one month navigation gesture.
    const wheel=(event:WheelEvent)=>{
      if(event.ctrlKey||!event.deltaY||Math.abs(event.deltaX)>Math.abs(event.deltaY))return;
      event.preventDefault();
      const now=performance.now();
      const newGesture=now-lastWheel>180;
      lastWheel=now;
      if(!newGesture||gesture?.dragging)return;
      stopSettling();
      const {previous,next}=monthStops();
      settle(event.deltaY>0?next:previous);
    };
    area.addEventListener("touchstart",begin,{passive:true});
    area.addEventListener("touchmove",drag,{passive:false});
    area.addEventListener("touchend",finish);
    area.addEventListener("touchcancel",finish);
    area.addEventListener("wheel",wheel,{passive:false});
    return ()=>{
      area.removeEventListener("touchstart",begin);
      area.removeEventListener("touchmove",drag);
      area.removeEventListener("touchend",finish);
      area.removeEventListener("touchcancel",finish);
      area.removeEventListener("wheel",wheel);
      stopSettling();
    };
  },[open,mobile]);

  useLayoutEffect(() => {
    if (open && focusRequested.current) {
      focusRequested.current = false;
      dialog.current?.querySelector<HTMLButtonElement>('[data-date="' + focused + '"]')?.focus();
    }
  }, [open, focused, month, mobileMonths, mobile]);

  useLayoutEffect(()=>{
    if(!open||mobile){
      previousDesktopMonth.current=null;
      return;
    }
    const previous=previousDesktopMonth.current;
    previousDesktopMonth.current=month;
    if(!previous||previous===month||window.matchMedia("(prefers-reduced-motion: reduce)").matches)return;
    const months=Array.from(scrollArea.current?.querySelectorAll<HTMLElement>(".range-month")??[]);
    const direction=month>previous?1:-1;
    const reset=()=>months.forEach(element=>{
      element.style.removeProperty("transform");
      element.style.removeProperty("opacity");
    });
    const animation=animate(months,{x:[direction*32,0],opacity:[0.85,1]},{
      type:"tween",duration:0.32,ease:[0.22,0.61,0.36,1],onComplete:reset,
    });
    return ()=>{
      animation.stop();
      reset();
    };
  },[open,mobile,month]);

  function show() {
    const initial = validDate(arrival) && arrival >= today ? arrival : today;
    setStart(initial);
    setEnd(validDate(departure) && departure > initial ? departure : "");
    setChoosingEnd(false);
    setMonth(firstOfMonth(initial));
    const selectedMonth=firstOfMonth(initial);
    // Normal stays begin at the current month. Distant saved dates start nearby,
    // with earlier months available by scrolling back.
    const distance=monthDistance(earliestMonth,selectedMonth);
    const first=distance>12?moveMonth(selectedMonth,-1):earliestMonth;
    setMobileMonths({first,count:Math.max(2,monthDistance(first,selectedMonth)+2)});
    prependAnchor.current=null;
    setFocused(initial);
    focusRequested.current = true;
    setOpen(true);
  }

  function select(day: string) {
    setFocused(day);
    if (!choosingEnd || day <= start) {
      setStart(day);
      setEnd("");
      setChoosingEnd(true);
    } else {
      setEnd(day);
      setChoosingEnd(false);
    }
  }

  function navigateMonth(amount: number) {
    const next = moveMonth(month, amount);
    if (next < earliestMonth) return;
    setMonth(next);
    setFocused(next < today ? today : next);
  }

  function handleDayKey(event: KeyboardEvent<HTMLButtonElement>, day: string) {
    const offsets: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    if (!(event.key in offsets)) return;
    event.preventDefault();
    const target = moveDay(day, offsets[event.key]);
    if (target < today) return;
    if(mobile){
      if(target<mobileMonths.first)setMobileMonths(previous=>({first:firstOfMonth(target),count:previous.count+1}));
      else if(target>lastDay(mobileLast))setMobileMonths(previous=>({...previous,count:previous.count+1}));
    }else{
      if (target < month) setMonth(firstOfMonth(target));
      else if (target > lastDay(secondMonth)) setMonth(moveMonth(firstOfMonth(target), -1));
    }
    focusRequested.current = true;
    setFocused(target);
  }

  function calendar(currentMonth: string) {
    const first = asDate(currentMonth);
    const days = asDate(lastDay(currentMonth)).getUTCDate();
    const label = monthFormat.format(first);
    return <section className="range-month" aria-label={label} key={currentMonth}>
      <h3>{label}</h3>
      <div className="range-days">
        {weekdays.map(day => <span key={day} className="range-weekday" aria-hidden="true">{day}</span>)}
        {Array.from({ length: first.getUTCDay() }, (_, i) => <span key={"blank-" + i} aria-hidden="true" />)}
        {Array.from({ length: days }, (_, i) => {
          const day = moveDay(currentMonth, i);
          const range = day === start ? "start" : day === end ? "end" : end && day > start && day < end ? "middle" : undefined;
          return <button type="button" key={day} data-date={day} data-range={range}
            aria-label={fullFormat.format(asDate(day)) + (day === start ? ", check-in" : day === end ? ", check-out" : "")}
            aria-pressed={day === start || day === end} aria-current={day === today ? "date" : undefined}
            disabled={day < today} tabIndex={focused === day ? 0 : -1}
            onFocus={() => setFocused(day)} onKeyDown={event => handleDayKey(event, day)}
            onClick={() => select(day)}>{i + 1}</button>;
        })}
      </div>
    </section>;
  }

  const summary = displayRange(arrival, departure);
  function loadEarlier(){
    const element=scrollArea.current;
    if(!element||mobileMonths.first<=earliestMonth||prependAnchor.current)return;
    prependAnchor.current={height:element.scrollHeight,top:element.scrollTop};
    setMobileMonths(previous=>({first:moveMonth(previous.first,-1),count:previous.count+1}));
  }
  return <div className="search-dates">
    <span className="search-date-label">Check-in – Check-out</span>
    <button ref={trigger} type="button" className="date-range-trigger"
      aria-label="Check-in and check-out dates" aria-description={summary} title={summary}
      aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? "search-date-range" : undefined} onClick={show}>
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4M17 3v4M3 10h18M8 15h2m4 0h2"/>
      </svg>
      <span className="search-field-copy"><span className="search-field-caption">Stay dates</span>
        <span className="date-range-summary">{summary}</span></span>
    </button>
    {open && <dialog ref={dialog} id="search-date-range" className="party-menu date-range-menu" aria-labelledby="range-heading"
      onCancel={() => setOpen(false)} onClick={event => { if (event.target === event.currentTarget) setOpen(false); }}>
      <div className="party-menu-content">
        <div className="range-header">
          {!mobile&&<button type="button" aria-label="Previous month" disabled={month <= earliestMonth} onClick={() => navigateMonth(-1)}>‹</button>}
          <h2 id="range-heading">Select dates</h2>
          {!mobile&&<button type="button" aria-label="Next month" onClick={() => navigateMonth(1)}>›</button>}
        </div>
        <p className="range-instruction" aria-live="polite">{choosingEnd ? "Choose your check-out date." : "Choose a check-in date or confirm the selected range."}</p>
        <div ref={scrollArea} className="range-calendars" role="region" aria-label="Calendar months"
          onScroll={mobile?event=>{if(!event.currentTarget.dataset.dragging&&event.currentTarget.scrollTop<32)loadEarlier()}:undefined}>
          {mobile?<>
            {mobileMonths.first>earliestMonth&&<button type="button" className="range-earlier" onClick={loadEarlier}>Earlier months</button>}
            {Array.from({length:mobileMonths.count},(_,i)=>calendar(moveMonth(mobileMonths.first,i)))}
            <div ref={bottom} className="range-load-more" aria-hidden="true"/>
          </>:<>{calendar(month)}{calendar(secondMonth)}</>}
        </div>
        <div className="range-footer">
          <p aria-live="polite"><span className="range-selected-label">Check-in – Check-out</span>{rangeReady ? displayRange(start, end) : shortFormat.format(asDate(start)) + " – Check-out"}
            {rangeReady && <small>{(Date.parse(end) - Date.parse(start)) / 86400000} night{Date.parse(end) - Date.parse(start) === 86400000 ? "" : "s"}</small>}
          </p>
          <button type="button" className="range-cancel" onClick={() => setOpen(false)}>Cancel</button>
          <button type="button" disabled={!rangeReady} onClick={() => { onChange(start, end); setOpen(false); }}>Done</button>
        </div>
      </div>
    </dialog>}
  </div>;
}
