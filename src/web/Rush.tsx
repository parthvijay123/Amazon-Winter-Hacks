import { useState } from "react";
import { Check, PhoneCall, Plus, Minus, Pencil, BusFront } from "lucide-react";
import { DispatchRecord } from "./DispatchRecord.js";
import { hasActiveVans } from "../domain/rush.js";
import { statusAt } from "../domain/shift.js";
import { dispatchCounts } from "../domain/dispatchRecord.js";
import { Distribution, RouteReason, VanRoutes } from "./VanRoutes.js";
import type { ShiftView } from "../api/handler.js";
import type { useShift } from "./useShift.js";
import { reviewRush } from "../domain/recovery.js";
import { RecoveryAdvice, SplitBedExample } from "./Recovery.js";
import "./rush.css";

const initial = [4, 3, 2, 3];

function Coverage({ label, people, total }: { label: string; people: number; total: number }) {
  return (
    <div className="coverage">
      <span>{label}</span>
      <span aria-hidden="true">
        <i style={{ width: (100 * people) / total + "%" }} />
      </span>
      <strong>
        {people} / {total}
      </strong>
    </div>
  );
}

export function Rush({
  shift,
  session,
}: {
  shift: ShiftView;
  session: ReturnType<typeof useShift>;
}) {
  const [sizes, setSizes] = useState(initial);
  const [savedSizes, saveSizes] = useState<number[]>();
  const { now, submit } = session;
  const last = shift.activity.findLast((e) => e.action === "dispatch");
  const active = hasActiveVans(shift, now);
  const [editing, setEditing] = useState(false);
  const [picked, select] = useState<number>();

  const result = reviewRush(shift, sizes, now);
  const { plan, sites, total, inOrder, largestFirst, call, recovery } = result;
  const teams = shift.holds.filter(
    (h) => (h.team === "A" || h.team === "B") && ["held", "arrived"].includes(statusAt(h, now)),
  );
  const example = savedSizes !== undefined;
  const complete = plan.people === total;
  const waiting = total - plan.people;
  const counts = sites.filter((s) => s.reason !== "verify").map((s) => s.free);
  const beds = counts.reduce((sum, n) => sum + n, 0);
  const trips = plan.destinations.flatMap((id) => {
    const site = sites.find((s) => s.id === id);
    return site ? [site.travelMinutes] : [];
  });
  const expectedVersion = shift.version;
  const site = call?.site;
  const report = shift.activity.at(-1);
  const confirmed =
    report?.action === "report"
      ? sites.find((s) => s.id === report.shelterId && s.reason !== "verify")
      : undefined;

  const step = active ? 2 : complete ? 1 : 0;
  const missed = result.nearestDestinations.findIndex((id, i) => !id && plan.destinations[i]);
  const selected = picked ?? (missed < 0 ? 0 : missed);
  const { incoming, arrived, unheld } = dispatchCounts(shift, last?.people ?? 0, now);

  return (
    <section className="rush" aria-label="Winter rush">
      <div className="rush-head rush-progress">
        <ol aria-label="Dispatch progress">
          {["Check beds", "Review plan", "Check in"].map((label, i) => (
            <li
              key={label}
              aria-current={step === i ? "step" : undefined}
              className={i < step ? "done" : ""}
            >
              <span>{i < step ? <Check size={14} /> : i + 1}</span>
              {label}
            </li>
          ))}
        </ol>
        {last && (
          <DispatchRecord key={last.version} shift={shift} dispatch={last} now={now} />
        )}
      </div>
      {active ? (
        <div className={unheld ? "rush-next" : "rush-next ready"} role="status">
          <div>
            <h2>
              {incoming} {incoming === 1 ? "person" : "people"} on the way · {arrived} checked in
              {unheld > 0 && " · " + unheld + " without a hold"}
            </h2>
            <p>
              {unheld
                ? "Open the dispatch record to see which holds expired or were released. Recheck availability before sending those groups."
                : incoming
                  ? "Each group has a 15-minute hold. When a van arrives, check everyone in together."
                  : "All groups checked in. Open the dispatch record to review their assignments."}
            </p>
          </div>
        </div>
      ) : (
        <>
          {last && (
            <p className="notice" role="status">
              All holds from the last dispatch expired or were released. Review the groups
              and shelter counts before reserving again.
            </p>
          )}
          <div className="rush-head demand">
            <div>
              <h2>{total} people need shelter tonight</h2>
              <p>
                {sizes.length} vans are waiting at Naya Bazaar. Each carries one group that needs
                beds at the same shelter.
              </p>
            </div>
            <div className="actions">
              <button
                type="button"
                className="queue-example"
                onClick={() => {
                  saveSizes(example ? undefined : sizes);
                  setSizes(savedSizes ?? [3, 3, 3, 3]);
                  select(example ? undefined : 3);
                }}
              >
                {example ? "Restore original groups" : "Try four groups of 3"}
              </button>
              <button type="button" aria-expanded={editing} onClick={() => setEditing(!editing)}>
                {editing ? <Check /> : <Pencil />} {editing ? "Done" : "Edit groups"}
              </button>
            </div>
          </div>
          {editing && (
            <div className="actions edit-vans">
              <button
                aria-label="Remove last van"
                disabled={sizes.length === 2}
                onClick={() => {
                  select(undefined);
                  setSizes(sizes.slice(0, -1));
                }}
              >
                <Minus /> Remove last van
              </button>
              <button
                disabled={sizes.length === 6}
                onClick={() => {
                  select(sizes.length);
                  setSizes([...sizes, 2]);
                }}
              >
                <Plus />
                Add van
              </button>
            </div>
          )}
          <ul className="van-lineup" aria-label="Groups waiting at Naya Bazaar">
            {sizes.map((n, i) => (
              <li key={i}>
                <BusFront size={17} aria-hidden="true" />
                <span>Van {i + 1}</span>
                {editing ? (
                  <select
                    aria-label={"Van " + (i + 1) + " group size"}
                    value={n}
                    onChange={(event) => {
                      select(undefined);
                      setSizes(
                        sizes.map((size, index) =>
                          index === i ? Number(event.target.value) : size,
                        ),
                      );
                    }}
                  >
                    {Array.from({ length: 12 }, (_, j) => (
                      <option key={j} value={j + 1}>
                        {j + 1}
                      </option>
                    ))}
                  </select>
                ) : (
                  <strong>
                    {n} {n === 1 ? "person" : "people"}
                  </strong>
                )}
              </li>
            ))}
          </ul>
          {teams.length > 0 && (
            <p className="team-counts">
              {teams.map((h) => (
                <span key={h.id}>
                  Team {h.team} {h.status === "arrived" ? "checked in" : "holds"} {h.people} at{" "}
                  {sites.find((s) => s.id === h.shelterId)?.name}.{" "}
                </span>
              ))}
              These beds are excluded.
              {!complete && " Choose New shift to try the vans without team bookings."}
            </p>
          )}
          <div className="rush-status" role="status">
            <h2>
              {complete
                ? "All " + total + " people fit without splitting a group"
                : beds < total
                  ? beds +
                    (beds === 1 ? " bed" : " beds") +
                    " verified · " +
                    (total - beds) +
                    " more needed"
                  : plan.people + " of " + total + " people fit · " + waiting + " waiting"}
            </h2>
            {confirmed && (
              <p>
                <Check size={16} aria-hidden="true" /> {confirmed.name} confirmed {confirmed.free}{" "}
                free {confirmed.free === 1 ? "bed" : "beds"}. {beds} verified in total.
              </p>
            )}
          </div>
          <div className="rush-overview">
            <Distribution result={result} sizes={sizes} />
            <div className={complete ? "rush-next ready" : "rush-next"}>
              {site && call && (call.gain === waiting || !recovery?.recheck) ? (
                <>
                  <div>
                    <h3>Why call {site.name}?</h3>
                    <p>
                      Its last report was{" "}
                      <strong>{Math.floor((now - site.reportedAt) / 60000)} minutes ago</strong>. We
                      only count reports less than 15 minutes old because beds may have been taken.
                    </p>
                    <p>
                      If {site.name} still has {site.free} {site.free === 1 ? "bed" : "beds"} free,
                      we can place{" "}
                      <strong>
                        {plan.people + call.gain} of {total} people
                      </strong>
                      .
                    </p>
                  </div>
                  <button
                    className="primary"
                    onClick={() => {
                      select(undefined);
                      void submit({
                        action: "report",
                        shelterId: site.id,
                        places: site.usable,
                        expectedVersion,
                        requestId: crypto.randomUUID(),
                      });
                    }}
                  >
                    <PhoneCall />
                    Simulate call · confirm {site.usable}
                    {site.free !== site.usable ? " total" : ""}
                  </button>
                  <small>This updates the count only. No real call is made.</small>
                </>
              ) : complete ? (
                <>
                  <div>
                    <h3>
                      {plan.people > inOrder
                        ? `Planning together fits ${total - inOrder} more ${total - inOrder === 1 ? "person" : "people"}`
                        : "How we chose the shelters"}
                    </h3>
                    <RouteReason result={result} sizes={sizes} />
                  </div>
                  <button
                    className="primary"
                    onClick={() =>
                      submit({
                        action: "dispatch",
                        sizes,
                        destinations: plan.destinations.filter((d) => d !== null),
                        expectedVersion,
                        requestId: crypto.randomUUID(),
                      })
                    }
                  >
                    Hold all {total} places
                  </button>
                  <small>Reserve these beds for 15 minutes, then check in each van.</small>
                </>
              ) : (
                recovery && <RecoveryAdvice recovery={recovery} />
              )}
            </div>
          </div>
          <details className="rush-math">
            <summary>Compare routes van by van</summary>
            <VanRoutes result={result} sizes={sizes} selected={selected} select={select} />
          </details>
          <SplitBedExample />
          <details className="rush-math">
            <summary>How is this calculated?</summary>
            <p>
              <strong>People needing beds</strong> · {sizes.join(" + ")} = {total}
            </p>
            <p>
              <strong>Verified free beds</strong> ·{" "}
              {counts.length > 1 && counts.join(" + ") + " = "}
              {beds}
            </p>
            <p>
              We subtract active holds and people already checked in. We skip reports that are 15
              minutes old or older. A van only fits if one shelter has room for its whole group.
            </p>
            <h3>How many people fit with each approach?</h3>
            <Coverage label="Nearest first" people={inOrder} total={total} />
            <Coverage label="Largest first" people={largestFirst} total={total} />
            <Coverage label="Plan together" people={plan.people} total={total} />
            <p>
              <strong>Nearest first</strong> sends each van to the nearest shelter with room,
              starting with Van 1. <strong>Largest first</strong> does the same for the biggest
              group first.
            </p>
            <p>
              <strong>Plan together</strong> compares combinations across all vans. It fits the most
              people, then the most groups. If still tied, it picks the shortest total travel time.
              The proposed drop-offs follow this plan.
            </p>
            {trips.length > 1 && (
              <p>
                <strong>Travel time across planned trips</strong> · {trips.join(" + ")} ={" "}
                {plan.minutes} minutes. This adds the van journeys together, even when they travel
                at the same time.
              </p>
            )}
          </details>
        </>
      )}
    </section>
  );
}
