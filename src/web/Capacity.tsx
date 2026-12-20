import { useState } from "react";
import type { availability } from "../domain/shift.js";
import type { useShift } from "./useShift.js";

type Session = ReturnType<typeof useShift>;
type Sites = ReturnType<typeof availability>;

export function Capacity({ session, sites }: { session: Session; sites: Sites }) {
  const [editing, setEditing] = useState<string>();
  const [places, setPlaces] = useState("");
  const site = sites.find((s) => s.id === editing);
  const version = session.shift?.version;
  if (version === undefined) return null;

  return (
    <>
      <h3>Places this shift</h3>
      <p className="meta">Select a shelter to record its count after a call.</p>
      <table aria-label="Shelter counts">
        <thead>
          <tr>
            <th>Shelter</th>
            <th>Free</th>
            <th>Held</th>
            <th>Arrived</th>
          </tr>
        </thead>
        <tbody>
          {sites.map((s) => (
            <tr key={s.id}>
              <th scope="row">
                <button
                  className="edit-count"
                  aria-expanded={s.id === editing}
                  onClick={() => {
                    setEditing(s.id === editing ? undefined : s.id);
                    setPlaces("");
                  }}
                >
                  {s.name}
                </button>
                {s.reason === "verify" ? (
                  <small>Call to verify</small>
                ) : (
                  <span className="age">
                    Updated {Math.floor((session.now - s.reportedAt) / 60000)} min ago
                  </span>
                )}
              </th>
              <td>{s.reason === "verify" ? "Unknown" : s.free}</td>
              <td>{s.held}</td>
              <td>{s.arrived}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {site && (
        <form
          className="count-form"
          onSubmit={(event) => {
            event.preventDefault();
            if (!places) return;
            void session.submit({
              action: "report",
              requestId: crypto.randomUUID(),
              shelterId: site.id,
              places: Number(places),
              expectedVersion: version,
            });
          }}
        >
          <h3>{site.name}</h3>
          <p id="count-help">
            Include the {site.held} held and {site.arrived} arrived in the total. The shift limit here is{" "}
            {site.openingPlaces}.
          </p>
          <div>
            <label htmlFor="count">Total usable places</label>
            <select
              id="count"
              aria-describedby="count-help"
              required
              value={places}
              onChange={(event) => setPlaces(event.target.value)}
            >
              <option value="" disabled>
                Choose total
              </option>
              {Array.from({ length: site.openingPlaces + 1 }, (_, n) => (
                <option key={n} value={n} disabled={n < site.held + site.arrived}>
                  {n} ·{" "}
                  {n < site.held + site.arrived
                    ? "already committed"
                    : n - site.held - site.arrived + " free"}
                </option>
              ))}
            </select>
            <button className="primary" disabled={!places}>
              Confirm count
            </button>
            <button type="button" onClick={() => setEditing(undefined)}>
              Cancel
            </button>
          </div>
        </form>
      )}
    </>
  );
}
