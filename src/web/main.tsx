import {
  ArrowLeft,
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
  Snowflake,
  Users,
} from "lucide-react";
import { ShiftMetrics } from "./Metrics.js";
import { ShiftMap } from "./ShiftMap.js";
import { History } from "./History.js";
import { Activity } from "./Activity.js";
import { createRoot } from "react-dom/client";
import { Banner, GroupSize } from "./Banner.js";
import { useEffect, useState } from "react";
import { hasActiveVans } from "../domain/rush.js";
import { availability, statusAt } from "../domain/shift.js";
import { Desk, Ticket } from "./Handoff.js";
import { shiftLink, useShift, type CommandTrace } from "./useShift.js";
import "./style.css";

type Session = ReturnType<typeof useShift>;
type Sites = ReturnType<typeof availability>;

function Notice({ session, sites }: { session: Session; sites: Sites }) {
  const { pending, error, busy, offline, shift, refresh, attemptedSite } = session;
  useEffect(() => {
    if (!busy && (pending || offline || error)) {
      document.getElementById("shift-notice")?.scrollIntoView({ block: "nearest" });
    }
  }, [busy, pending, offline, error]);
  if (busy)
    return (
      <p className={shift ? "shift-busy" : "notice"} role="status">
        {shift
          ? "Checking the shift…"
          : "Opening the shift… The first local startup may take a minute."}
      </p>
    );
  if (pending || offline)
    return (
      <div id="shift-notice" className="notice alert" role="alert">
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
    outdated_plan: "The shelter counts changed. No new beds were held. Review the updated plan.",
    vans_assigned: "This shift already has a convoy. Check incoming groups.",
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
    <p id="shift-notice" role="status" className="notice">
      {error
        ? (messages[error] ?? "Request rejected. Refresh and review the shift.")
        : "Opening shift…"}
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
        const Building =
          site.id === "motia" ? Building2 : site.id === "fatehpuri" ? Landmark : Hotel;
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
              {stale
                ? "Call to verify"
                : site.reason
                  ? site.free
                    ? "Too few"
                    : "Full"
                  : "Verified"}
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

function Simulation({
  planning,
  onTrace,
}: {
  planning: boolean;
  onTrace: (trace: CommandTrace | undefined) => void;
}) {
  const session = useShift(onTrace);
  const { role, shift, busy, now, pending, offline, select, start, refresh } = session;
  const [sizes, setSizes] = useState({ A: 3, B: 3 });
  useEffect(() => setSizes({ A: 3, B: 3 }), [shift?.id]);
  const count = role === "desk" ? 1 : sizes[role];
  const sites = shift ? availability(shift, count, now) : [];
  const locked = busy || !!pending;
  const rush = planning && role === "desk";
  const dispatched = shift && hasActiveVans(shift, now);
  useEffect(() => {
    window.scrollTo(0, 0);
    document.getElementById("simulation-title")?.focus({ preventScroll: true });
  }, [rush]);
  const previous = shift?.holds.findLast((h) => h.team === role);
  const status = previous && statusAt(previous, now);
  const ticket = previous && (status === "held" || status === "arrived") ? previous : undefined;
  const other = role === "A" ? "B" : "A";
  const matches = sites.filter((s) => !s.reason).length;
  const verified = sites.reduce((sum, site) => sum + (site.reason === "verify" ? 0 : site.free), 0);
  const largest = Math.max(0, ...sites.map((s) => s.openingPlaces));
  const canRecheck = sites.some(
    (s) => s.openingPlaces - s.held - s.arrived >= count &&
      (s.reason === "verify" || s.usable < s.openingPlaces),
  );
  return (
    <main>
      <div className="page-title dispatch-title">
        <div>
          <h1 id="simulation-title" tabIndex={-1}>
            {rush ? "Winter rush" : "Shelter dispatch"}
          </h1>
          <p>
            {rush
              ? "Delhi simulation · You run the night desk when several groups need shelter at once."
              : "Delhi winter simulation · Find beds for one group with an outreach team, or plan for several vans at the desk."}
          </p>
        </div>
        <div className="actions">
          <button
            disabled={locked || !shift}
            aria-label="Refresh"
            title="Refresh shelter counts"
            onClick={refresh}
          >
            <RefreshCw />
          </button>
          <button
            disabled={locked}
            onClick={() => void start()}
          >
            <Plus />
            New shift
          </button>
          {rush ? (
            <button
              onClick={() => {
                location.hash = "simulation";
              }}
            >
              <ArrowLeft /> Back to desk
            </button>
          ) : (
            <button
              className="primary"
              disabled={locked || !shift || offline}
              onClick={() => {
                if (role !== "desk") select("desk");
                location.hash = "winter-rush";
              }}
            >
              <Snowflake /> {dispatched ? "View winter rush" : "Plan winter rush"}
            </button>
          )}
        </div>
      </div>
      {shift && !rush && <ShiftMetrics sites={sites} />}
      <Notice session={session} sites={sites} />
      {shift && (
        <>
          <div className="workspace" hidden={rush}>
            <div className="setup sheet">
              <nav aria-label="Simulation role">
                {(["A", "B", "desk"] as const).map((r) => (
                  <button
                    key={r}
                    disabled={locked}
                    aria-pressed={r === role}
                    onClick={() => select(r)}
                  >
                    {r === "desk" ? "Desk" : "Team " + r}
                  </button>
                ))}
              </nav>
              {role === "desk" ? (
                <div>
                  <h2>Arrival desk</h2>
                  <p>
                    Check in a group when it arrives, or update a shelter’s bed count.
                  </p>
                </div>
              ) : ticket ? (
                <div>
                  <h2>{ticket.status === "held" ? "On the way" : "Checked in"}</h2>
                  <p>
                    {ticket.people} {ticket.people === 1 ? "person" : "people"} at{" "}
                    {sites.find((s) => s.id === ticket.shelterId)?.name}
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
                    {matches
                      ? "Choose a shelter below. " +
                        matches +
                        (matches === 1 ? " shelter fits" : " shelters fit") +
                        " the whole group."
                      : count > largest
                        ? `The largest shelter here takes ${largest}. Ask the desk to find another shelter for all ${count} together.`
                        : (verified >= count
                            ? `${verified} free beds, but no shelter has ${count} together. `
                            : "No confirmed match yet. ") +
                          (canRecheck
                            ? "Open Desk to recheck the shelter counts."
                            : "Ask the desk to find another shelter for the whole group.")}
                  </p>
                </div>
              )}
              <div className="team-link">
                <a target="_blank" rel="noopener" href={shiftLink(shift.id, other)}>
                  Open Team {other} <ArrowUpRight />
                </a>
                <p>Try the same beds in a second tab.</p>
              </div>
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
              <Desk planning={rush} key={shift.id} session={session} sites={sites} />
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
          <Activity shift={shift} expanded={false} />
        </>
      )}
    </main>
  );
}

function App() {
  const [trace, setTrace] = useState<CommandTrace>();
  const [historical, setHistorical] = useState(location.hash === "#history");
  const [planning, setPlanning] = useState(location.hash === "#winter-rush");
  const [started, setStarted] = useState(!historical);
  useEffect(() => {
    function sync() {
      const historyMode = location.hash === "#history";
      if (!historyMode) {
        setStarted(true);
        setPlanning(location.hash === "#winter-rush");
      }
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
          location.hash = next ? "history" : historical && planning ? "winter-rush" : "simulation";
        }}
      />
      {started && (
        <div hidden={historical}>
          <Simulation planning={planning} onTrace={setTrace} />
        </div>
      )}
      {historical && <History />}
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
