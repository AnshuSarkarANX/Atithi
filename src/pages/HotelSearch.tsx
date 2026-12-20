import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { directory, type Suggestion } from "@/api/marketplace";
import { nextDay, propertyToday, validDate } from "@/lib/stay";
import { useAnchoredDialog } from "@/lib/useAnchoredDialog";
import { DateRangePicker } from "./DateRangePicker";

const recentKey = "atithi.recent-hotels";
function recentHotels(): string[] {
  try {
    const values = JSON.parse(localStorage.getItem(recentKey) ?? "[]");
    return Array.isArray(values)
      ? values
          .filter((v) => typeof v === "string" && /^[a-z0-9-]+$/.test(v))
          .slice(0, 5)
      : [];
  } catch {
    return [];
  }
}
export function rememberHotel(slug: string) {
  try {
    localStorage.setItem(
      recentKey,
      JSON.stringify(
        [slug, ...recentHotels().filter((s) => s !== slug)].slice(0, 5),
      ),
    );
  } catch {
    /* Search still works without device history. */
  }
}
const MAX_ADULTS = 40,
  MAX_CHILDREN = 10,
  MAX_ROOMS = 25;
function initialNumber(value: string | null, fallback: number, max: number) {
  const parsed = Number(value ?? fallback);
  return Number.isInteger(parsed)
    ? Math.max(1, Math.min(max, parsed))
    : fallback;
}
function Stepper({
  label,
  value,
  min,
  max,
  change,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  change: (delta: number) => void;
}) {
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const latest = useRef({ value, min, max, change });
  useEffect(() => {
    latest.current = { value, min, max, change };
  }, [value, min, max, change]);
  const stop = () => clearTimeout(timer.current);
  useEffect(() => () => clearTimeout(timer.current), []);
  function start(delta: number) {
    stop();
    change(delta);
    function repeat() {
      const current = latest.current;
      if (
        delta < 0 ? current.value <= current.min : current.value >= current.max
      )
        return;
      current.change(delta);
      timer.current = setTimeout(repeat, 120);
    }
    timer.current = setTimeout(repeat, 400);
  }
  return (
    <div className="guest-stepper">
      <span>{label}</span>
      <div className="step-controls">
        {[-1, 1].map((delta) => (
          <span key={delta} style={{ display: "contents" }}>
            {delta === 1 && <output aria-label={label}>{value}</output>}
            <button
              type="button"
              aria-label={
                (delta === 1 ? "Increase " : "Decrease ") + label.toLowerCase()
              }
              disabled={delta === 1 ? value >= max : value <= min}
              onPointerDown={(e) => {
                if (e.button === 0) {
                  e.preventDefault();
                  start(delta);
                }
              }}
              onPointerUp={stop}
              onPointerLeave={stop}
              onPointerCancel={stop}
              onContextMenu={(e) => e.preventDefault()}
              onClick={(e) => {
                if (e.detail === 0) change(delta);
              }}
            >
              {delta === 1 ? "+" : "−"}
            </button>
          </span>
        ))}
      </div>
    </div>
  );
}
export default function HotelSearch({
  params,
  home,
}: {
  params: URLSearchParams;
  home: boolean;
}) {
  const navigate = useNavigate();
  const today = propertyToday();
  const [arrival, setArrival] = useState(params.get("check_in") || today);
  const [departure, setDeparture] = useState(
    params.get("check_out") || nextDay(today),
  );
  const [q, setQ] = useState(params.get("q") ?? "");
  const [hotel, setHotel] = useState(params.get("hotel"));
  const [term, setTerm] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [expanded, setExpanded] = useState(false);
  const partyButton = useRef<HTMLButtonElement>(null);
  const partyDialog = useRef<HTMLDialogElement>(null);
  const [adults, setAdults] = useState(() =>
    initialNumber(params.get("adults"), 2, MAX_ADULTS),
  );
  const [count, setCount] = useState(() =>
    Math.min(adults, initialNumber(params.get("rooms"), 1, MAX_ROOMS)),
  );
  const [ages, setAges] = useState<string[]>(() =>
    (params.get("ages")?.split(",") ?? [])
      .slice(0, MAX_CHILDREN)
      .map((a) => (/^\d{1,2}$/.test(a) && Number(a) <= 17 ? a : "")),
  );
  useAnchoredDialog(expanded, partyDialog, partyButton, home, 352);
  const children = ages.length;
  const agesReady = ages.every((a) => a !== "");
  const partySummary = adults + " adult" + (adults === 1 ? "" : "s") +
    (children ? " · " + children + " child" + (children === 1 ? "" : "ren") : "") +
    " · " + count + " room" + (count === 1 ? "" : "s");
  const [error, setError] = useState("");
  const [recent] = useState(recentHotels);
  const popular = useQuery({
    queryKey: ["places", recent],
    queryFn: ({ signal }) => directory("", recent, signal),
    retry: false,
    enabled: home || open,
  });
  useEffect(() => {
    const id = setTimeout(() => setTerm(q.trim()), 220);
    return () => clearTimeout(id);
  }, [q]);
  const matches = useQuery({
    queryKey: ["suggest", term],
    queryFn: ({ signal }) => directory(term, [], signal),
    enabled: open && !!term,
    retry: false,
  });
  const list = term ? matches : popular;
  const options = term === q.trim() ? (list.data?.suggestions ?? []) : [];
  function choose(option: Suggestion) {
    setQ(option.label);
    setHotel(option.slug);
    setOpen(false);
    setActive(-1);
    setError("");
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!q.trim()) return setError("Enter a city, locality or hotel.");
    if (!validDate(arrival) || !validDate(departure) || arrival < today || departure <= arrival)
      return setError("Choose a future checkout after check-in.");
    if (!agesReady) {
      setExpanded(true);
      return setError("Choose an age for every child.");
    }
    const next = new URLSearchParams({
      q: q.trim(),
      check_in: arrival,
      check_out: departure,
      adults: String(adults),
      rooms: String(count),
    });
    if (!home && q.trim() === params.get("q")) {
      for (const key of [
        "min",
        "max",
        "kind",
        "wifi",
        "ac",
        "parking",
        "restaurant",
        "breakfast",
        "free",
        "instant",
        "sort",
      ]) {
        if (params.has(key)) next.set(key, params.get(key)!);
      }
    }
    if (hotel) next.set("hotel", hotel);
    if (children) next.set("ages", ages.join(","));
    setExpanded(false);
    setError("");
    navigate("/search?" + next);
  }
  return (
    <>
      <section
        className={"guest-search-section" + (home ? " market-home-search" : "")}
        aria-label="Search hotels"
      >
        <form onSubmit={submit}>
          <div className={"market-fields" + (home ? "" : " search-fields")}>
            {home && (
              <div
                className="destination"
                onBlur={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget))
                    setOpen(false);
                }}
              >
                <label htmlFor="destination" className="sr-only">
                  Destination
                </label>
                <input
                  id="destination"
                  placeholder="City, locality or hotel"
                  type="search"
                  required
                  autoComplete="off"
                  maxLength={500}
                  title={q}
                  role="combobox"
                  aria-autocomplete="list"
                  aria-expanded={open}
                  aria-controls="destinations"
                  aria-activedescendant={
                    open && options[active] ? "place-" + active : undefined
                  }
                  value={q}
                  onFocus={() => setOpen(true)}
                  onClick={() => setOpen(true)}
                  onChange={(e) => {
                    setQ(e.target.value);
                    setHotel(null);
                    setOpen(true);
                    setActive(-1);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") {
                      setOpen(false);
                      setActive(-1);
                    }
                    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                      e.preventDefault();
                      setOpen(true);
                      const next =
                        e.key === "ArrowDown"
                          ? Math.min(active + 1, options.length - 1)
                          : Math.max(active - 1, 0);
                      setActive(next);
                      document
                        .getElementById("place-" + next)
                        ?.scrollIntoView({ block: "nearest" });
                    }
                    if (open && e.key === "Enter" && options[active]) {
                      e.preventDefault();
                      choose(options[active]);
                    }
                  }}
                />
                {open && (
                  <div
                    className="places"
                    id="destinations"
                    role="listbox"
                    aria-label="Destinations in India"
                  >
                    {options.map((option, i) => (
                      <div
                        role="option"
                        id={"place-" + i}
                        key={option.slug ?? option.label}
                        aria-selected={i === active}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => choose(option)}
                      >
                        {option.label}
                        {option.slug && <small>Hotel</small>}
                      </div>
                    ))}
                    {!options.length && (
                      <p>
                        {list.isError
                          ? "Suggestions unavailable. Search by name."
                          : list.isFetching || term !== q.trim()
                            ? "Looking up places…"
                            : "No suggestions. Try searching by name."}
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}
            <DateRangePicker arrival={arrival} departure={departure} today={today} home={home}
              onChange={(checkIn,checkOut)=>{
                setArrival(checkIn);
                setDeparture(checkOut);
                setError("");
              }}/>
            <div className="party">
              <span>Guests &amp; rooms</span>
              <button
                ref={partyButton}
                type="button"
                aria-label="Guests & rooms"
                aria-description={partySummary}
                title={partySummary}
                aria-haspopup="dialog"
                aria-expanded={expanded}
                aria-controls="party-fields"
                onClick={() => setExpanded(!expanded)}
              >
                <span className="party-summary min-w-0 truncate">{partySummary}</span>
              </button>
            </div>
            <button type="submit" disabled={!agesReady}>
              Search
            </button>
          </div>
          {expanded && (
            <dialog
              className="party-fields party-menu"
              id="party-fields"
              ref={partyDialog}
              aria-label="Guests and rooms"
              onCancel={() => setExpanded(false)}
              onClick={(e) => {
                if (e.target === e.currentTarget) setExpanded(false);
              }}
            >
              <div className="party-menu-content">
                <Stepper
                  label="Adults"
                  value={adults}
                  min={1}
                  max={MAX_ADULTS}
                  change={(delta) => {
                    const next = Math.max(
                      1,
                      Math.min(MAX_ADULTS, adults + delta),
                    );
                    setAdults(next);
                    setCount(Math.min(count, next));
                  }}
                />
                <Stepper
                  label="Children"
                  value={children}
                  min={0}
                  max={MAX_CHILDREN}
                  change={(delta) =>
                    setAges((previous) =>
                      delta > 0 && previous.length < MAX_CHILDREN
                        ? [...previous, ""]
                        : delta < 0
                          ? previous.slice(0, -1)
                          : previous,
                    )
                  }
                />
                <div className="child-ages">
                  {ages.map((age, i) => (
                    <select
                      key={i}
                      aria-label={"Age of child " + (i + 1)}
                      value={age}
                      required
                      onChange={(e) =>
                        setAges((previous) =>
                          previous.map((a, j) =>
                            i === j ? e.target.value : a,
                          ),
                        )
                      }
                    >
                      <option value="">Age of child {i + 1}</option>
                      <option value="0">Under 1</option>
                      {Array.from({ length: 17 }, (_, n) => (
                        <option key={n + 1} value={n + 1}>
                          {n + 1}
                        </option>
                      ))}
                    </select>
                  ))}
                </div>
                <Stepper
                  label="Rooms"
                  value={count}
                  min={1}
                  max={Math.min(adults, MAX_ROOMS)}
                  change={(delta) =>
                    setCount((previous) =>
                      Math.max(
                        1,
                        Math.min(adults, MAX_ROOMS, previous + delta),
                      ),
                    )
                  }
                />
                {!agesReady && (
                  <p role="status">Select an age for every child to search.</p>
                )}
                <button
                  type="button"
                  disabled={!agesReady}
                  onClick={() => setExpanded(false)}
                >
                  Done
                </button>
              </div>
            </dialog>
          )}
          {error && <p role="alert">{error}</p>}
        </form>
      </section>
      {home && popular.data && (
        <div className="quick-places">
          <div>
            <strong>Popular destinations</strong>
            {popular.data.suggestions.slice(0, 5).map((p) => (
              <button key={p.label} onClick={() => choose(p)}>
                {p.name}
              </button>
            ))}
          </div>
          {!!popular.data.recent.length && (
            <div>
              <strong>Recently viewed</strong>
              {popular.data.recent.map((p) => (
                <button key={p.slug} onClick={() => choose(p)}>
                  {p.name}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </>
  );
}
