import { ChevronLeft, ChevronRight } from "lucide-react";
import { groupByShelter, type planRush } from "../domain/rush.js";

type Result = ReturnType<typeof planRush>;

interface RoutesProps {
  result: Result;
  sizes: number[];
  selected: number;
  select: (index: number) => void;
}

// Replay the two proposals separately. Only earlier rows consume beds at this step.
function freeBefore(
  site: string,
  free: number,
  routes: (string | null)[],
  sizes: number[],
  index: number,
) {
  return routes
    .slice(0, index)
    .reduce<number>((left, id, i) => (id === site ? left - sizes[i]! : left), free);
}

function Fit({ free, size, chosen }: { free: number; size: number; chosen: boolean }) {
  const difference = free - size;
  return (
    <div className={chosen ? "fit-choice" : ""}>
      <span className="bed-strip" aria-hidden="true">
        {Array.from({ length: free }, (_, i) => (
          <i key={i} className={chosen && i < size ? "planned" : ""} />
        ))}
      </span>
      <span>
        {free} free ·{" "}
        {difference < 0 ? -difference + " short" : difference === 0 ? "exact fit" : "fits"}
      </span>
    </div>
  );
}

export function VanRoutes({ result, sizes, selected, select }: RoutesProps) {
  const { sites, plan, nearestDestinations, inOrder, total } = result;
  const compare = nearestDestinations.some((id, i) => id !== plan.destinations[i]);
  const routesToShow = compare ? [nearestDestinations, plan.destinations] : [plan.destinations];
  const size = sizes[selected]!;
  const name = (id: string | null | undefined) => sites.find((s) => s.id === id)?.name ?? "Waiting";
  const destination = plan.destinations[selected];
  const nearest = nearestDestinations[selected];
  const closest = sites.find((s) => s.id === nearest);
  const nearestFree =
    closest && freeBefore(closest.id, closest.free, nearestDestinations, sizes, selected);
  return (
    <div className="rush-grid">
      <div>
        <p className="van-hint">Select a van to see the beds left after earlier groups.</p>
        <table className="van-routes" aria-label="Shelter proposals for each van">
          <thead>
            <tr>
              <th scope="col">Van</th>
              <th scope="col">People</th>
              {compare && <th scope="col">Nearest first</th>}
              <th scope="col">{compare ? "Plan together" : "Destination"}</th>
            </tr>
          </thead>
          <tbody>
            {sizes.map((n, i) => (
              <tr key={i} className={i === selected ? "following" : ""}>
                <th scope="row">
                  <button type="button" aria-pressed={i === selected} onClick={() => select(i)}>
                    Van {i + 1}
                  </button>
                </th>
                <td>{n}</td>
                {compare && (
                  <td className={nearestDestinations[i] ? "" : "unplaced"}>
                    {name(nearestDestinations[i])}
                  </td>
                )}
                <td className={plan.destinations[i] ? "proposed" : "unplaced"}>
                  {name(plan.destinations[i])}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th colSpan={2} scope="row">
                People who fit
              </th>
              {compare && (
                <td>
                  {inOrder} of {total}
                </td>
              )}
              <td className="proposed">
                {plan.people} of {total}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
      <div className="rush-result">
        <div className="rush-head">
          <h3>
            Van {selected + 1} needs {size} {size === 1 ? "bed" : "beds"}
          </h3>
          <div className="actions">
            <button
              type="button"
              aria-label="Previous van"
              disabled={!selected}
              onClick={() => select(selected - 1)}
            >
              <ChevronLeft />
            </button>
            <button
              type="button"
              aria-label="Next van"
              disabled={selected === sizes.length - 1}
              onClick={() => select(selected + 1)}
            >
              <ChevronRight />
            </button>
          </div>
        </div>
        <p>
          {selected ? "Beds left after earlier vans." : "Beds before the first van leaves."} Green
          blocks show the beds this group would use.
        </p>
        <table className="fit-table" aria-label="Beds available before this van">
          <thead>
            <tr>
              <th scope="col">Shelter</th>
              {compare && <th scope="col">Nearest first</th>}
              <th scope="col">{compare ? "Plan together" : "Beds available"}</th>
            </tr>
          </thead>
          <tbody>
            {sites.map((site) => (
              <tr key={site.id}>
                <th scope="row">
                  {site.name}
                  <small>{site.travelMinutes} min</small>
                </th>
                {site.reason === "verify" ? (
                  <td colSpan={routesToShow.length}>Old count · call to verify</td>
                ) : (
                  routesToShow.map((routes, method) => (
                    <td key={method}>
                      <Fit
                        free={freeBefore(site.id, site.free, routes, sizes, selected)}
                        size={size}
                        chosen={routes[selected] === site.id}
                      />
                    </td>
                  ))
                )}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="bed-key" aria-live="polite">
          {nearestFree !== undefined && closest ? (
            <>
              {closest.name} can take Van {selected + 1}. That leaves {nearestFree} − {size} ={" "}
              {nearestFree - size} {nearestFree - size === 1 ? "bed" : "beds"} there.{" "}
            </>
          ) : (
            <>
              No single shelter has enough beds for Van {selected + 1}
              {compare && " under “Nearest first”"}.{" "}
            </>
          )}
          {nearest !== destination && destination && (
            <>Planning together sends this group to {name(destination)}.</>
          )}
          {!destination && <>This group is waiting in the proposed plan.</>}
        </p>
      </div>
    </div>
  );
}

type DistributionProps = Pick<RoutesProps, "result" | "sizes">;

export function Distribution({ result, sizes }: DistributionProps) {
  const { plan, sites, total } = result;
  const groups = groupByShelter(sizes, plan.destinations);
  const waiting = groups.get(null);
  const complete = plan.people === total;
  return (
    <section className="distribution">
      <h3>{complete ? "Proposed drop-offs" : "Shelter reports"}</h3>
      <ul>
        {sites.map((site) => {
          const vans = groups.get(site.id) ?? [];
          const used = vans.reduce((sum, van) => sum + van.people, 0);
          const stale = site.reason === "verify";
          return (
            <li key={site.id}>
              <div>
                <strong>{site.name}</strong>
                <small>{site.travelMinutes} min away</small>
              </div>
              <div className="shelter-load">
                {stale ? (
                  <span className="unverified">{site.free} last reported · unverified</span>
                ) : (
                  <>
                    <strong>
                      {complete && vans.length > 0
                        ? vans.map((v) => v.people).join(" + ") +
                          (vans.length > 1 ? " = " + used : "") +
                          (used === 1 ? " bed" : " beds")
                        : site.free + (site.free === 1 ? " bed free" : " beds free")}
                    </strong>
                    <small>
                      {vans.length
                        ? (complete ? "For " : "Could take ") +
                          vans.map((v) => "Van " + v.van).join(" + ")
                        : "No group assigned"}
                    </small>
                  </>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {waiting && (
        <p>
          <strong>Still waiting</strong> ·{" "}
          {waiting.map((v) => "Van " + v.van + " (" + v.people + ")").join(" and ")}
        </p>
      )}
    </section>
  );
}

export function RouteReason({ result, sizes }: DistributionProps) {
  const { sites, plan, nearestDestinations, inOrder } = result;
  const missed = nearestDestinations.findIndex((id) => id === null);
  const name = (id: string | null | undefined) => sites.find((s) => s.id === id)?.name;
  if (missed < 0) {
    return (
      <p>
        Every group fits. When several plans fit everyone, the desk picks the one with the shortest
        combined travel time.
      </p>
    );
  }
  const left = sites.flatMap((site) => {
    if (site.reason === "verify") return [];
    const free = freeBefore(site.id, site.free, nearestDestinations, sizes, missed);
    return free > 0 ? [free + (free === 1 ? " bed at " : " beds at ") + site.name] : [];
  });
  const moved = nearestDestinations.findIndex((id, i) => i < missed && id !== plan.destinations[i]);
  const need = sizes[missed]!;
  const freed = nearestDestinations[moved];
  const sharing = freed ? groupByShelter(sizes, plan.destinations).get(freed) : undefined;
  return (
    <>
      <p>
        Choosing the closest available shelter each time would place only{" "}
        <strong>
          {inOrder} of {result.total} people
        </strong>
        . Van {missed + 1} needs {need === 1 ? "one bed" : need + " beds together"}.{" "}
        {left.length
          ? "By then, the only spaces left are " + left.join(" and ") + "."
          : "Earlier vans would take every bed."}
      </p>
      <p>
        {moved >= 0 && (
          <>
            Send Van {moved + 1} to <strong>{name(plan.destinations[moved])}</strong> instead of{" "}
            {name(nearestDestinations[moved])}.{" "}
          </>
        )}
        {sharing && sharing.length > 1 && (
          <>
            {name(freed)} can then take vans {sharing.map((v) => v.van).join(" and ")}.{" "}
          </>
        )}
        Van {missed + 1} gets {need === 1 ? "one bed" : "all " + need + " beds"} at{" "}
        <strong>{name(plan.destinations[missed])}</strong>.
      </p>
    </>
  );
}
