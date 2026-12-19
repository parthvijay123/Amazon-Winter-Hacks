import { useState } from "react";
import { compareGroups } from "../domain/planning.js";
import type { Shift } from "../domain/shift.js";
import "./planner.css";

function Size({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (n: number) => void;
}) {
  return (
    <label>
      {label}
      <select value={value} onChange={(event) => onChange(Number(event.target.value))}>
        {Array.from({ length: 12 }, (_, index) => (
          <option key={index} value={index + 1}>
            {index + 1} {index ? "people" : "person"}
          </option>
        ))}
      </select>
    </label>
  );
}

type Destination = { name: string; travelMinutes: number };

function destination(site?: Destination) {
  return site ? site.name + " · " + site.travelMinutes + " min" : "No match";
}

export function Planner({ shift, now }: { shift: Shift; now: number }) {
  const [a, setA] = useState(3);
  const [b, setB] = useState(5);
  const { first, second, joint } = compareGroups(shift, a, b, now);
  const same = joint && first?.id === joint.first.id && second?.id === joint.second.id;

  return (
    <details className="planner">
      <summary>Compare two groups</summary>
      <p>
        Try two incoming group sizes against the latest counts on this screen. This comparison reserves
        no places.
      </p>
      <div className="sizes">
        <Size label="First group" value={a} onChange={setA} />
        <Size label="Second group" value={b} onChange={setB} />
      </div>
      <div aria-live="polite">
        <div className="plans">
          <section>
            <h4>Nearest first</h4>
            <p>
              <b>{a}</b> {destination(first)}
            </p>
            <p>
              <b>{b}</b> {destination(second)}
            </p>
          </section>
          <section className={joint ? "fit" : "no-fit"}>
            <h4>Plan together</h4>
            {joint ? (
              <>
                <p>
                  <b>{a}</b> {destination(joint.first)}
                </p>
                <p>
                  <b>{b}</b> {destination(joint.second)}
                </p>
              </>
            ) : (
              <p>No verified combination fits both groups.</p>
            )}
          </section>
        </div>
        {joint && (
          <p className="decision">
            {same
              ? "The nearest choices already work."
              : !second && first
                ? "Choosing " +
                  joint.first.name +
                  " for the first group keeps " +
                  joint.second.name +
                  " available for the second."
                : "Both groups fit with less total travel."}{" "}
            The two trips total {joint.minutes} minutes.
          </p>
        )}
        {!joint && (
          <p className="decision">Check any outdated reports above or ask the desk for more options.</p>
        )}
      </div>
      <p className="meta">
        Each group stays together. Refresh before deciding. Teams must place their own holds.
      </p>
    </details>
  );
}
