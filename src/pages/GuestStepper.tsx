import { useEffect, useRef } from "react";

export function GuestStepper({
  label,
  value,
  min,
  max,
  change,
  accessibleLabel,
}: {
  label: string;
  accessibleLabel?: string;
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
            {delta === 1 && <output aria-label={accessibleLabel??label}>{value}</output>}
            <button
              type="button"
              aria-label={
                (delta === 1 ? "Increase " : "Decrease ") + (accessibleLabel??label).toLowerCase()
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
