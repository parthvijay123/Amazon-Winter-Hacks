import { useRef, useState } from "react";
import { ClipboardList, Download, X } from "lucide-react";
import type { Manifest } from "../domain/commands.js";
import { matchReservations } from "../domain/dispatchRecord.js";
import { statusAt, type Shift } from "../domain/shift.js";
import "./dispatchRecord.css";

const labels = {
  held: "On the way",
  arrived: "Checked in",
  released: "Released",
  expired: "Expired",
};

export function DispatchRecord({
  shift,
  dispatch,
  now,
}: {
  shift: Shift;
  dispatch: { version: number; vans: number };
  now: number;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [record, setRecord] = useState<Manifest | "failed" | null>(null);
  const { version } = dispatch;
  const holds = record && record !== "failed" ? matchReservations(record, shift, dispatch) : undefined;
  const url = "/api/shifts/" + shift.id + "/dispatch/" + version;

  async function open() {
    dialog.current?.showModal();
    if (holds) return;
    setRecord(null);
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(25_000) });
      if (!response.ok) throw new Error("Dispatch unavailable");
      const issued: Manifest = await response.json();
      setRecord(issued || "failed");
    } catch {
      setRecord("failed");
    }
  }

  return (
    <>
      <button type="button" onClick={open} aria-haspopup="dialog">
        <ClipboardList /> Dispatch record
      </button>
      <dialog className="dispatch-record" ref={dialog} aria-labelledby="record-title">
        <button
          className="square"
          aria-label="Close dispatch record"
          onClick={() => dialog.current?.close()}
        >
          <X />
        </button>
        <h2 id="record-title">Dispatch record</h2>
        {!record ? (
          <p role="status">Reading the original reservations…</p>
        ) : !holds ? (
          <p role="alert">Couldn’t verify this record. Close it, refresh the desk and try again.</p>
        ) : (
          <>
            <p>Original destinations and group sizes, with each van’s latest status.</p>
            <ul>
              {holds.map((hold) => {
                const status = statusAt(hold, now);
                const site = shift.shelters.find((s) => s.id === hold.shelterId);
                return (
                  <li key={hold.id}>
                    <div>
                      <strong>{hold.team} · {site?.name}</strong>
                      <div className="meta">
                        {hold.people} {hold.people === 1 ? "person" : "people"}
                      </div>
                    </div>
                    <b className={status}>{labels[status]}</b>
                  </li>
                );
              })}
            </ul>
            <footer>
              <span>{document.documentElement.dataset.mode}</span>
              <a href={url} download="dispatch-record.json">
                <Download /> Original JSON
              </a>
            </footer>
          </>
        )}
      </dialog>
    </>
  );
}
