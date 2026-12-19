import { BedDouble, CheckCheck, Clock3, PhoneCall, type LucideIcon } from "lucide-react";
import { memo, useId } from "react";
import type { availability } from "../domain/shift.js";

// Each unit is one dot. Leave open space around the distinguishing details at phone sizes.
const glyphs = {
  building: "M1 9 10.5 1 20 9H17V18H4V9Z M8 18V11H13V18Z M9 6H12V9H9Z",
  report: "M6 3H2V19H19V3H15V5H17V17H4V5H6Z M7 1H14V6H7Z M6 11L8 9L10 11L14 7L16 9L10 15Z",
  people:
    "M10 5A3.5 3.5 0 1 1 3 5A3.5 3.5 0 1 1 10 5 M18 6A3 3 0 1 1 12 6A3 3 0 1 1 18 6 M0 18V16Q0 10 6.5 10T13 16V18Z M13 11Q21 10 21 16V18H15Q15 13 13 11",
  alert: "M10.5 0L21 18H0Z M10.5 4L3.5 16H17.5Z M9 7H12V12H9Z M9 13H12V15H9Z",
  bed: "M0 2H2V12H19V8H21V18H19V15H2V18H0Z M3 6H8V10H3Z M9 5H15Q18 5 18 8V10H9Z",
  time: "M20 9.5A9.5 9.5 0 1 1 1 9.5A9.5 9.5 0 1 1 20 9.5 M18 9.5A7.5 7.5 0 1 1 3 9.5A7.5 7.5 0 1 1 18 9.5 M9 4H11V9L15 11L14 13L9 10Z",
  done: "M12 5A4 4 0 1 1 4 5A4 4 0 1 1 12 5 M0 18Q0 10 10 11L8 13L13 18Z M10 13L12 11L14 13L19 8L21 10L14 17Z",
  call: "M1 2L6 0L9 6L6 9Q8 13 12 14L15 11L21 14L19 19Q2 18 1 2 M12 0Q20 0 21 9H19Q18 2 12 2Z M12 4Q16 4 17 9H15Q15 6 12 6Z",
};

const Pictogram = memo(function Pictogram({ art }: { art: keyof typeof glyphs }) {
  const id = useId();
  return (
    <svg aria-hidden="true" viewBox="0 0 21 19">
      <defs>
        <pattern id={id} width="1" height="1" patternUnits="userSpaceOnUse">
          <circle cx="0.5" cy="0.5" r="0.41" fill="currentColor" />
        </pattern>
      </defs>
      <rect width="21" height="19" fill={`url(#${id})`} opacity="0.11" />
      <path d={glyphs[art]} fill={`url(#${id})`} fillRule="evenodd" />
    </svg>
  );
});

export type Metric = {
  label: string;
  value: string | number;
  hint: string;
  icon: LucideIcon;
  art: keyof typeof glyphs;
};
export function Metrics({ items }: { items: Metric[] }) {
  return (
    <div className="metrics">
      {items.map(({ label, value, hint, icon: Icon, art }) => (
        <div className={"metric " + art} key={label}>
          <span>
            <Icon />
            {label}
          </span>
          <strong>{value}</strong>
          <small>{hint}</small>
          <Pictogram art={art} />
        </div>
      ))}
    </div>
  );
}

export function ShiftMetrics({ sites }: { sites: ReturnType<typeof availability> }) {
  const verified = sites.filter((site) => site.reason !== "verify");
  const total = (key: "free" | "arrived" | "held") =>
    (key === "free" ? verified : sites).reduce((n, s) => n + s[key], 0);
  return (
    <Metrics
      items={[
        {
          label: "Verified free",
          value: total("free"),
          hint: verified.length + " of " + sites.length + " reports fresh",
          icon: BedDouble,
          art: "bed",
        },
        {
          label: "On hold",
          value: total("held"),
          hint: "Beds reserved",
          icon: Clock3,
          art: "time",
        },
        {
          label: "Checked in",
          value: total("arrived"),
          hint: "People arrived",
          icon: CheckCheck,
          art: "done",
        },
        {
          label: "Needs a call",
          value: sites.length - verified.length,
          hint: "Reports ≥15 min old",
          icon: PhoneCall,
          art: "call",
        },
      ]}
    />
  );
}
