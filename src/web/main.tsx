import {
  ArrowRight,
  ArrowUpRight,
  Building2,
  CircleCheck,
  Clock3,
  Hotel,
  Landmark,
  PhoneCall,
  Plus,
  RefreshCw,
  Users,
} from "lucide-react";
import { ShiftMetrics } from "./Metrics.js";
import { ShiftMap } from "./ShiftMap.js";
import { History } from "./History.js";
import { Activity } from "./Activity.js";
import { createRoot } from "react-dom/client";
import { Banner, GroupSize } from "./Banner.js";
import { useEffect, useState } from "react";
import { availability, statusAt } from "../domain/shift.js";
import { Desk, Ticket } from "./Handoff.js";
import { shiftLink, useShift, type CommandTrace } from "./useShift.js";
import "./style.css";

type Session = ReturnType<typeof useShift>;
type Sites = ReturnType<typeof availability>;

function Notice({ session, sites }: { session: Session; sites: Sites }) {
  const { pending, error, busy, offline, shift, refresh, attemptedSite } = session;
  if (busy)
    return (
      <p className="notice" role="status">
        {shift ? "Checking the shift…" : "Opening the shift… The first local startup may take a minute."}
      </p>
    );
  if (pending || offline)
    return (
      <div className="notice alert" role="alert">
        {pending
          ? "The outcome is unknown. Retry the same request before making another choice."
          : "Couldn’t reach the shift. Check the local service and try again."}
        <button onClick={refresh}>{pending ? "Retry request" : "Try again"}</button>
      </div>
    );
  const next = sites.find((s) => !s.reason);
  const messages: Record<string, string> = {
    insufficient:
      (attemptedSite ?? "The selected shelter") +
      " no longer has enough places." +
      (next ? " " + next.name + " has room for everyone." : ""),
    verify: "That report is now too old. Contact the desk to verify.",
    outdated_report:
      "The shift changed while you were checking. Review the latest counts and confirm again.",
    places_committed: "This total would remove places already held or occupied. Review the count.",
    invalid_capacity: "That total exceeds the places allocated to this shift.",
    team_assigned: "This team already has an assignment. Check the current details below.",
    inactive: "This hold has expired or was already closed. Check the current totals.",
    replayed: "This request was already processed. Showing its current status.",
    review_required: "Two other updates arrived. Check the new counts before trying again.",
    unknown_shift: "This shift is no longer available. Start a new one.",
    shift_limit: "This simulation has reached its limit. Start a new shift.",
  };
  if (!error && shift) return null;
  return (
    <p role="status" className="notice">
      {error ? (messages[error] ?? "Request rejected. Refresh and review the shift.") : "Opening shift…"}
    </p>
  );
}

function ShelterList({ sites, count, session }: { sites: Sites; count: number; session: Session }) {
  const { role, submit } = session;
  if (role === "desk") return null;
  return (
    <section className="sheet list">
      <div className="list-title">
        <h2>Shelter availability</h2>
        <span className="meta">
          <Clock3 />
          15 min hold
        </span>
      </div>
      <div className="site labels" aria-hidden="true">
        <span>Shelter</span>
        <span>Travel</span>
        <span>Places</span>
        <span>Last report</span>
        <span>Status</span>
        <span>Action</span>
      </div>
      {sites.map((site) => {
        const stale = site.reason === "verify";
        const Building = site.id === "motia" ? Building2 : site.id === "fatehpuri" ? Landmark : Hotel;
        const age = Math.floor((session.now - site.reportedAt) / 60000);
        return (
          <article key={site.id} className="site">
            <h3>
              <i className={site.id}>
                <Building />
              </i>
              {site.name}
            </h3>
            <span className="travel">{site.travelMinutes} min</span>
            <span className="places">
              {site.free} {stale ? "reported" : "free"}
            </span>
            <span className="age">{age ? age + " min ago" : "Just now"}</span>
            <span className={"state " + (site.reason ?? "")}>
              {stale ? <PhoneCall /> : site.reason ? <Users /> : <CircleCheck />}
              {stale ? "Call to verify" : site.reason ? (site.free ? "Too few" : "Full") : "Verified"}
            </span>
            {site.reason ? (
              stale ? (
                <button className="link" onClick={() => session.select("desk")}>
                  View desk
                  <ArrowRight />
                </button>
              ) : (
                <span className="dash">—</span>
              )
            ) : (
              <button
                className="primary"
                aria-label={"Hold " + count + " at " + site.name}
                onClick={() =>
                  submit({
                    action: "hold",
                    requestId: crypto.randomUUID(),
                    shelterId: site.id,
                    people: count,
                    team: role,
                  })
                }
              >
                Hold {count}
                <ArrowRight />
              </button>
            )}
          </article>
        );
      })}
    </section>
  );
}

function Simulation({ onTrace }: { onTrace: (trace: CommandTrace | undefined) => void }) {
  const session = useShift(onTrace);
  const { role, shift, busy, now, pending, offline, select, start, refresh } = session;
  const [sizes, setSizes] = useState({ A: 3, B: 3 });
  const count = role === "desk" ? 1 : sizes[role];
  const sites = shift ? availability(shift, count, now) : [];
  const locked = busy || !!pending;
  const previous = shift?.holds.findLast((h) => h.team === role);
  const status = previous && statusAt(previous, now);
  const ticket = previous && (status === "held" || status === "arrived") ? previous : undefined;
  const other = role === "A" ? "B" : "A";
  const matches = sites.filter((s) => !s.reason).length;
  const includesStale = sites.some((s) => s.reason === "verify" && s.openingPlaces >= count);
  return (
    <main>
      <div className="page-title">
        <div>
          <h1>Shelter dispatch</h1>
          <p>Delhi simulation · Two outreach teams and one desk share the same shelters. No real bookings.</p>
        </div>
        <div className="actions">
          <button disabled={locked || !shift} onClick={refresh}>
            <RefreshCw />
            Refresh
          </button>
          <button
            className="dark"
            disabled={locked}
            onClick={() => {
              setSizes({ A: 3, B: 3 });
              void start();
            }}
          >
            <Plus />
            New shift
          </button>
        </div>
      </div>
      {shift && <ShiftMetrics sites={sites} />}
      <Notice session={session} sites={sites} />
      {shift && (
        <>
          <div className="workspace">
            <div className="setup sheet">
              <nav aria-label="Simulation role">
                {(["A", "B", "desk"] as const).map((r) => (
                  <button key={r} disabled={locked} aria-pressed={r === role} onClick={() => select(r)}>
                    {r === "desk" ? "Desk" : "Team " + r}
                  </button>
                ))}
              </nav>
              {role === "desk" ? (
                <div>
                  <h2>Arrival desk</h2>
                  <p>Check in groups or update shelter counts.</p>
                </div>
              ) : ticket ? (
                <div>
                  <h2>{ticket.status === "held" ? "On the way" : "Checked in"}</h2>
                  <p>
                    {ticket.people} at {sites.find((s) => s.id === ticket.shelterId)?.name} ·{" "}
                    {ticket.id.toUpperCase()}
                  </p>
                </div>
              ) : (
                <div>
                  <div className="group">
                    <h2>
                      <Users />
                      Team {role} group size
                    </h2>
                    <fieldset disabled={locked || offline}>
                      <GroupSize
                        count={count}
                        change={(n) => {
                          session.clearNotice();
                          setSizes({ ...sizes, [role]: n });
                        }}
                      />
                    </fieldset>
                  </div>
                  <p role="status">
                    Each team helps one group.{" "}
                    {matches
                      ? matches +
                        (matches === 1 ? " shelter fits" : " shelters fit") +
                        " the whole group."
                      : includesStale
                        ? "No verified match. Ask the desk to verify a count."
                        : "No verified match for this group size."}
                  </p>
                </div>
              )}
              {!locked && (
                <a target="_blank" rel="noopener" href={shiftLink(shift.id, other)}>
                  Open Team {other}
                  <ArrowUpRight />
                </a>
              )}
            </div>
            <ShiftMap
              key={shift.id + role + count + (ticket?.id ?? "")}
              sites={sites}
              destination={ticket?.shelterId}
            />
          </div>
          <fieldset
            disabled={locked || offline || session.error === "unknown_shift"}
            aria-label="Shift controls"
          >
            {role === "desk" ? (
              <Desk key={shift.id} session={session} sites={sites} />
            ) : ticket ? (
              <Ticket session={session} hold={ticket} sites={sites} />
            ) : (
              <>
                {(status === "released" || status === "expired") && (
                  <p role="status" className="notice">
                    Previous hold {status}.
                  </p>
                )}
                <ShelterList session={session} sites={sites} count={count} />
              </>
            )}
          </fieldset>
          <Activity shift={shift} expanded={role === "desk"} />
        </>
      )}
    </main>
  );
}

function App() {
  const [trace, setTrace] = useState<CommandTrace>();
  const [historical, setHistorical] = useState(location.hash === "#history");
  const [started, setStarted] = useState(!historical);
  useEffect(() => {
    function sync() {
      const historyMode = location.hash === "#history";
      if (!historyMode) setStarted(true);
      setHistorical(historyMode);
    }
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  return (
    <>
      <Banner
        historical={historical}
        trace={trace}
        switchMode={(next) => {
          location.hash = next ? "history" : "simulation";
        }}
      />
      {started && (
        <div hidden={historical}>
          <Simulation onTrace={setTrace} />
        </div>
      )}
      {historical && <History />}
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
