import { useState } from "react";
import { ArrowUpRight, House, Navigation, Route } from "lucide-react";
import type { availability } from "../domain/shift.js";
import { origin, stops } from "./delhi.js";

type Point = readonly [number, number];
const locations: Readonly<Record<string, (typeof stops)[keyof typeof stops] | undefined>> = stops;

// Scale the map and its overlays together. The viewport crops excess streets without stretching them.
function position([x, y]: Point) {
  return { left: (100 * x) / 7000 + "%", top: (100 * y) / 4400 + "%" };
}

export function ShiftMap({
  sites,
  destination,
}: {
  sites: ReturnType<typeof availability>;
  destination?: string | undefined;
}) {
  const [picked, setPicked] = useState("");
  const active = sites.find((s) => s.id === (picked || destination)) ?? sites.find((s) => !s.reason);
  const stop = active && locations[active.id];

  if (sites.some((s) => !locations[s.id])) {
    return (
      <p className="sheet legacy">
        This shift uses the earlier fictional shelters. Choose <strong>New shift</strong> to try the
        Delhi map.
      </p>
    );
  }

  return (
    <section className="sheet delhi" aria-label="Old Delhi simulation map">
      <div className="map">
        <div className="streets">
          <span className="district" style={position([1870, 1990])}>
            Sadar Bazar
          </span>
          <span className="district" style={position([4040, 2420])}>
            Chandni Chowk
          </span>
          <span className="district fort" style={position([4860, 2650])}>
            Red Fort
          </span>
          <span className="district" style={position([3360, 3080])}>
            Chawri Bazar
          </span>
          <span className="district river" style={position([6380, 1910])}>
            Yamuna
          </span>
          {stop && (
            <svg viewBox="0 0 7000 4400" aria-hidden="true" className="road">
              <path d={stop.route} />
              <path d={stop.route} className={active?.reason ?? ""} />
            </svg>
          )}
          <div className="origin" style={position(origin)} title="Team start · Naya Bazaar">
            <Navigation size={14} fill="currentColor" />
          </div>
          {sites.map((s) => {
            const marker = locations[s.id]!;
            const label = s.reason === "verify" ? "Call to verify" : s.free + " free";
            return (
              <button
                key={s.id}
                className={"pin " + (s.reason ?? "")}
                aria-pressed={s.id === active?.id}
                aria-label={s.name + ", " + s.travelMinutes + " minutes, " + label}
                title={label}
                style={position(marker.point)}
                onClick={() => setPicked(s.id === picked ? "" : s.id)}
              >
                <House />
                {s.name}
                <span>{s.travelMinutes} min</span>
              </button>
            );
          })}
        </div>
        <a
          className="map-credit"
          href="https://www.openstreetmap.org/copyright"
          target="_blank"
          rel="noopener"
        >
          © OpenStreetMap contributors
        </a>
      </div>
      <div className="map-key" aria-live="polite">
        <Route />
        {stop && active ? (
          <>
            <span>
              Naya Bazaar → <strong>{active.name}</strong> · ~{(stop.metres / 1000).toFixed(1)} km
            </span>
            <a
              href={"https://www.delhishelterboard.in/occupancy-report/ns-detail.php?nsid=" + stop.code}
              target="_blank"
              rel="noopener"
              aria-label={"DUSIB record for " + active.name}
            >
              DUSIB {String(stop.code).padStart(3, "0")} <ArrowUpRight />
            </a>
          </>
        ) : (
          <span>From Naya Bazaar · Select a shelter to inspect its route</span>
        )}
      </div>
    </section>
  );
}
