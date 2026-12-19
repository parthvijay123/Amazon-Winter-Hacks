import { Rush } from "./Rush.js";
import { Planner } from "./Planner.js";
import { Capacity } from "./Capacity.js";
import { hasActiveVans } from "../domain/rush.js";
import { statusAt } from "../domain/shift.js";
import type { Hold, availability } from "../domain/shift.js";
import type { useShift } from "./useShift.js";

type Session = ReturnType<typeof useShift>;
type Sites = ReturnType<typeof availability>;

function countdown(expiresAt: number, now: number) {
  const seconds = Math.max(0, Math.ceil((expiresAt - now) / 1000));
  return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
}

export function Desk({
  session,
  sites,
  planning,
}: {
  session: Session;
  sites: Sites;
  planning: boolean;
}) {
  const { now, shift, submit } = session;
  if (!shift) return null;
  const queue = shift.holds.filter((h) => statusAt(h, now) === "held");
  const showArrivals = !planning || hasActiveVans(shift, now);
  return (
    <>
      <div hidden={!planning}>
        <Rush shift={shift} session={session} />
      </div>
      <section className="panel" hidden={!showArrivals}>
        <h2>Incoming groups</h2>
        <p>Match the reference before checking in the whole group.</p>
        <section className="sheet">
          {queue.length === 0 && (
            <p className="row">
              No groups on the way. A new hold will appear here after you refresh.
            </p>
          )}
          {queue.map((h) => (
            <div className="row" key={h.id}>
              <div>
                <h3>
                  {h.team.startsWith("Van ") ? h.team : "Team " + h.team} ·{" "}
                  {sites.find((s) => s.id === h.shelterId)?.name}
                </h3>
                <p className="meta">
                  <code>{h.id}</code> · {countdown(h.expiresAt, now)} left
                </p>
              </div>
              <div className="actions">
                {h.team.startsWith("Van ") && (
                  <button
                    onClick={() =>
                      submit({
                        action: "release",
                        team: h.team,
                        holdId: h.id,
                        requestId: crypto.randomUUID(),
                      })
                    }
                  >
                    Release
                  </button>
                )}
                <button
                  className="primary"
                  onClick={() =>
                    submit({ action: "arrive", holdId: h.id, requestId: crypto.randomUUID() })
                  }
                >
                  Check in {h.people}
                </button>
              </div>
            </div>
          ))}
        </section>
      </section>
      {planning ? (
        <details className="rush-counts">
          <summary>Review or update shelter counts</summary>
          <Capacity key={shift.version} session={session} sites={sites} />
        </details>
      ) : (
        <>
          <section className="panel">
            <Capacity key={shift.version} session={session} sites={sites} />
          </section>
          <Planner shift={shift} now={now} />
        </>
      )}
    </>
  );
}

export function Ticket({ session, hold, sites }: { session: Session; hold: Hold; sites: Sites }) {
  const site = sites.find((s) => s.id === hold.shelterId);
  const travelling = hold.status === "held";
  return (
    <section className="ticket" role="status">
      <p className="eyebrow">
        {travelling ? "Places held" : "Checked in"} · Team {hold.team}
      </p>
      <h2>{site?.name}</h2>
      <p>
        {hold.people} {hold.people === 1 ? "person" : "people"} · {site?.travelMinutes} min away
      </p>
      <div className="receipt">
        <span>
          Desk reference <code>{hold.id}</code>
        </span>
        {travelling && (
          <strong aria-live="off">{countdown(hold.expiresAt, session.now)} left</strong>
        )}
      </div>
      {travelling && (
        <>
          <p>Show the reference at the desk before the hold expires.</p>
          <button
            onClick={() =>
              session.submit({
                action: "release",
                team: hold.team,
                holdId: hold.id,
                requestId: crypto.randomUUID(),
              })
            }
          >
            Release hold
          </button>
        </>
      )}
    </section>
  );
}
