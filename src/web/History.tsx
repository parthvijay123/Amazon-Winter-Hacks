import { ArrowUpRight, ClipboardCheck, House, TriangleAlert, Users } from "lucide-react";
import { useState } from "react";
import { summarizeNight } from "../domain/history.js";
import { nights } from "../domain/nights.js";
import { Metrics } from "./Metrics.js";
import { GroupSize } from "./Banner.js";
import "./history.css";

const source = "https://www.delhishelterboard.in/occupancy-report/";
function dateLabel(iso: string) {
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}
export function History() {
  const [index, select] = useState(nights.length - 1);
  const [size, resize] = useState(3);
  const selected = nights[index]!;
  const summary = nights.map((n) => summarizeNight(n.groups, size));
  const day = summary[index]!;
  const date = dateLabel(selected.date);
  const places = size === 1 ? "place" : "places";
  const group = size === 1 ? "1 person" : size + " people";
  return (
    <main>
      <div className="page-title">
        <div>
          <h1>Delhi shelter occupancy</h1>
          <p>{date} 2026 · DUSIB night report · Historical data only</p>
        </div>
        <a className="button" target="_blank" rel="noopener" href={source}>
          View source <ArrowUpRight />
        </a>
      </div>
      <Metrics
        items={[
          {
            icon: House,
            label: "Listed shelters",
            art: "building",
            value: day.listed,
            hint: "Six shelter types",
          },
          {
            icon: ClipboardCheck,
            label: "Reports received",
            art: "report",
            value: day.reported,
            hint: day.missing + " missing",
          },
          {
            icon: Users,
            label: "Night occupancy",
            art: "people",
            value: day.occupancy.toLocaleString("en-IN"),
            hint: "Overnight guests",
          },
          {
            icon: TriangleAlert,
            label: "Needs review",
            art: "alert",
            value: day.flagged,
            hint: "Capacity mismatch",
          },
        ]}
      />
      <div className="workspace archive">
        <section className="sheet setup">
          <div className="group">
            <h2>Group size</h2>
            <GroupSize count={size} change={resize} />
          </div>
          <div aria-live="polite">
            <h2 className="result">
              {day.fit} <span>of {day.listed} shelters</span>
            </h2>
            <p>
              On {date}, the overnight count at each was at least{" "}
              <strong>{size} {places} below capacity</strong>.
            </p>
            <p className="excluded">
              {day.tooSmall} too small · {day.missing} missing reports · {day.flagged} flagged
            </p>
          </div>
        </section>
        <section className="sheet graph">
          <h2>Shelters at least {size} {places} below capacity</h2>
          <p>Select a night to see its figures. Current availability is unknown.</p>
          <div className="bars">
            {summary.map((row, i) => (
              <button
                aria-pressed={i === index}
                onClick={() => select(i)}
                key={i}
                aria-label={
                  dateLabel(nights[i]!.date) + ", " + row.fit + " shelters at least " + size + " " + places + " below capacity"
                }
              >
                <strong>{row.fit}</strong>
                <i style={{ height: (row.fit / row.listed) * 100 + "%" }} />
                <span>{dateLabel(nights[i]!.date)}</span>
              </button>
            ))}
          </div>
        </section>
      </div>
      <section className="sheet breakdown">
        <div className="table-heading">
          <h2>{date} · Report by shelter type</h2>
          <p>
            Shelters are grouped by unused places. Only the last column counts people.{" "}
            <span className="scroll-hint"> Scroll across →</span>
          </p>
        </div>
        <div className="scroll-table" tabIndex={0} role="region" aria-label="Shelter type comparison">
          <table aria-label={date + " shelter counts for " + group}>
            <thead>
              <tr>
                {[
                  "Shelter type",
                  "Total sites",
                  "No report",
                  "Needs review",
                  size === 1 ? "Full" : "Under " + size + " places",
                  size === 1 ? "1 or more" : size + "+ places",
                  "People staying",
                ].map((t) => (
                  <th scope="col" key={t}>
                    {t}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {selected.groups.map((g) => {
                const r = summarizeNight([g], size);
                return (
                  <tr key={g.name}>
                    <th scope="row">{g.name.replace("Rcc", "RCC")}</th>
                    <td>{r.listed}</td>
                    <td>{r.missing}</td>
                    <td>{r.flagged}</td>
                    <td>{r.reported === r.flagged ? "—" : r.tooSmall}</td>
                    <td>{r.reported === r.flagged ? "—" : r.fit}</td>
                    <td>{r.reported ? r.occupancy.toLocaleString("en-IN") : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">All types</th>
                <td>{day.listed}</td>
                <td>{day.missing}</td>
                <td>{day.flagged}</td>
                <td>{day.tooSmall}</td>
                <td>{day.fit}</td>
                <td>{day.occupancy.toLocaleString("en-IN")}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>
      <details className="trace">
        <summary>How to read these numbers</summary>
        <p>
          <strong>Unused places</strong> equal listed capacity minus the overnight count. For example, a
          shelter with 20 places and {20 - size} people staying had {size} unused {places}.
        </p>
        <p>
          <strong>No report</strong> means the overnight count is unknown. <strong>Needs review</strong>{" "}
          flags zero capacity or a count above capacity. Neither group enters the comparison. The
          overnight total includes all reported counts, even flagged ones.
        </p>
        <p>
          A dash means there was no usable count. Zero means none. More shelters reporting on one night
          can raise the bar even if the same number of places were in use.
        </p>
        <p>
          Source ·{" "}
          <a href={source} target="_blank" rel="noopener">
            Delhi Urban Shelter Improvement Board
          </a>
          , snapshot from 19 December 2026 at 13:16 IST. The source changes daily. Site eligibility,
          travel and live availability are unknown.
        </p>
      </details>
    </main>
  );
}
