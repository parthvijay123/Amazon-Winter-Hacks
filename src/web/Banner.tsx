import { ChartNoAxesColumn, CircleHelp, LayoutDashboard, Minus, Plus, X } from "lucide-react";
import { useRef } from "react";
import type { CommandTrace } from "./useShift.js";

export function Banner({
  historical,
  trace,
  switchMode,
}: {
  historical: boolean;
  trace: CommandTrace | undefined;
  switchMode: (next: boolean) => void;
}) {
  const help = useRef<HTMLDialogElement>(null);
  return (
    <header className="mast">
      <div className="brand">
        <svg width="33" height="33" viewBox="0 0 36 36" fill="none" aria-hidden="true">
          <path
            d="M2 15 17 4l9 6.6M2 25l15-11 16 12M9 31l8-6 8 6"
            stroke="#20ac71"
            strokeWidth="5.3"
            strokeLinejoin="round"
          />
          <circle cx="30" cy="6" r="3.3" fill="#112e24" />
        </svg>
        RaatSetu
      </div>
      <nav aria-label="Mode">
        <button aria-pressed={!historical} onClick={() => switchMode(false)}>
          <LayoutDashboard />
          Simulation
        </button>
        <button aria-pressed={historical} onClick={() => switchMode(true)}>
          <ChartNoAxesColumn />
          Historical data
        </button>
      </nav>
      <button
        className="square"
        aria-label="How to use RaatSetu"
        onClick={() => help.current?.showModal()}
      >
        <CircleHelp />
      </button>
      <dialog ref={help} aria-labelledby="help-title">
        <button className="square" aria-label="Close instructions" onClick={() => help.current?.close()}>
          <X />
        </button>
        <h2 id="help-title">How to use RaatSetu</h2>
        <h3>Simulation</h3>
        <p>
          Open Team B in another tab before Team A holds three places at Motia Khan. Try the same hold in
          Team B. Choose an alternative and use Desk to check the teams in.
        </p>
        <p>
          Pick a shelter at the desk to update its count after a simulated call. Reports and holds each
          last 15 minutes. New shift starts a separate scenario.
        </p>
        <p>
          Select a pin to see the estimated road distance from Naya Bazaar and the shelter’s DUSIB
          record. Routes are for this exercise only. Timings, reports and holds are simulated.
        </p>
        <h3>Historical data</h3>
        <p>
          Choose a night and a group size to explore Delhi’s published occupancy figures. These records
          cannot confirm availability or make reservations.
        </p>
        {!historical && (
          <details className="trace">
            <summary>Run details</summary>
            <p>{document.documentElement.dataset.mode}</p>
            {trace && (
              <p>
                Last command · {trace.outcome} · version {trace.version}
                <br />
                Request ID <code>{trace.id}</code>
              </p>
            )}
          </details>
        )}
      </dialog>
    </header>
  );
}

export function GroupSize({ count, change }: { count: number; change: (size: number) => void }) {
  return (
    <div className="stepper">
      <button aria-label="Decrease group size" disabled={count === 1} onClick={() => change(count - 1)}>
        <Minus />
      </button>
      <strong aria-live="polite">
        {count} {count === 1 ? "person" : "people"}
      </strong>
      <button aria-label="Increase group size" disabled={count === 12} onClick={() => change(count + 1)}>
        <Plus />
      </button>
    </div>
  );
}
