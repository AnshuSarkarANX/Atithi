import { useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { validDate } from "@/lib/stay";
import { useAnchoredDialog } from "@/lib/useAnchoredDialog";

const monthFormat = new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });
const shortFormat = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
const fullFormat = new Intl.DateTimeFormat("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const asDate = (value: string) => new Date(value + "T00:00:00Z");
const isoDate = (value: Date) => value.toISOString().slice(0, 10);
const firstOfMonth = (day: string) => day.slice(0, 7) + "-01";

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
  const [focused, setFocused] = useState(today);
  const focusRequested = useRef(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const secondMonth = moveMonth(month, 1);
  const earliestMonth = firstOfMonth(today);
  const rangeReady = validDate(start) && validDate(end) && start >= today && end > start;

  useAnchoredDialog(open, dialog, trigger, home, 640, "start", 290);
  useLayoutEffect(() => {
    if (open && focusRequested.current) {
      focusRequested.current = false;
      dialog.current?.querySelector<HTMLButtonElement>('[data-date="' + focused + '"]')?.focus();
    }
  }, [open, focused, month]);

  function show() {
    const initial = validDate(arrival) && arrival >= today ? arrival : today;
    setStart(initial);
    setEnd(validDate(departure) && departure > initial ? departure : "");
    setChoosingEnd(false);
    setMonth(firstOfMonth(initial));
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
    if (target < month) setMonth(firstOfMonth(target));
    else if (target > lastDay(secondMonth)) setMonth(moveMonth(firstOfMonth(target), -1));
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
  return <div className="search-dates">
    <span className="search-date-label">Check-in – Check-out</span>
    <button ref={trigger} type="button" className="date-range-trigger"
      aria-label="Check-in and check-out dates" aria-description={summary} title={summary}
      aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? "search-date-range" : undefined} onClick={show}>
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4M17 3v4M3 10h18M8 15h2m4 0h2"/>
      </svg>
      <span className="date-range-summary">{summary}</span>
    </button>
    {open && <dialog ref={dialog} id="search-date-range" className="party-menu date-range-menu" aria-labelledby="range-heading"
      onCancel={() => setOpen(false)} onClick={event => { if (event.target === event.currentTarget) setOpen(false); }}>
      <div className="party-menu-content">
        <div className="range-header">
          <button type="button" aria-label="Previous month" disabled={month <= earliestMonth} onClick={() => navigateMonth(-1)}>‹</button>
          <h2 id="range-heading">Select dates</h2>
          <button type="button" aria-label="Next month" onClick={() => navigateMonth(1)}>›</button>
        </div>
        <p className="range-instruction" aria-live="polite">{choosingEnd ? "Choose your check-out date." : "Choose a check-in date or confirm the selected range."}</p>
        <div className="range-calendars">{calendar(month)}{calendar(secondMonth)}</div>
        <div className="range-footer">
          <p aria-live="polite">{rangeReady ? displayRange(start, end) : shortFormat.format(asDate(start)) + " – Check-out"}
            {rangeReady && <small>{(Date.parse(end) - Date.parse(start)) / 86400000} night{Date.parse(end) - Date.parse(start) === 86400000 ? "" : "s"}</small>}
          </p>
          <button type="button" className="range-cancel" onClick={() => setOpen(false)}>Cancel</button>
          <button type="button" disabled={!rangeReady} onClick={() => { onChange(start, end); setOpen(false); }}>Done</button>
        </div>
      </div>
    </dialog>}
  </div>;
}
