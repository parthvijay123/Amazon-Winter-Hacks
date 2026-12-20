import { useState } from "react";
import { splitBedExample, type Recovery } from "../domain/recovery.js";
import "./recovery.css";

function beds(n: number) {
  return n === 1 ? "1 bed" : n + " beds";
}

export function RecoveryAdvice({ recovery }: { recovery: Recovery }) {
  const { remaining, waiting, recheck, minimum, shortage } = recovery;
  const spare = remaining.flatMap(({ name, free, assigned }) =>
    free !== null && free > assigned ? [name + " has " + beds(free - assigned) + " left"] : [],
  );
  const groups = waiting.map(
    ({ van, people }) => "Van " + van + " needs " + beds(people) + " at one shelter",
  );
  return (
    <div className="recovery-advice" aria-live="polite">
      <h3>
        {shortage ? "Short by " + beds(shortage) : "The spare beds are split across shelters"}
      </h3>
      <p>
        {groups.join(". ")}.{spare.length > 0 && " " + spare.join(". ") + "."}
      </p>
      {recheck ? (
        <p>
          <strong>Recheck {recheck.site.name}.</strong> If it has {beds(recheck.usable)} in total,
          including existing holds and arrivals, everyone fits. Open “Review or update shelter
          counts” below to enter the new total.
        </p>
      ) : (
        <p>
          <strong>
            Ask another shelter to take{" "}
            {waiting.length === 1 ? "the waiting group" : "the waiting groups"}.
          </strong>{" "}
          {minimum && (
            <>
              Even the smallest increase would require {minimum.extra} more{" "}
              {minimum.extra === 1 ? "bed" : "beds"} at {minimum.site.name}. That would exceed its
              limit of {beds(minimum.site.openingPlaces)}.
            </>
          )}
        </p>
      )}
    </div>
  );
}

const example = splitBedExample();

export function SplitBedExample() {
  const [replanned, setReplanned] = useState(false);
  const { sizes, proposed, remaining, plan, waiting } = example;
  const routes = replanned ? plan.destinations : proposed;
  const placed = replanned
    ? plan.people
    : sizes.slice(1).reduce((sum, n) => sum + n, waiting.people);
  return (
    <details
      className="rush-math split-beds"
      onToggle={(event) => {
        if (!event.currentTarget.open) setReplanned(false);
      }}
    >
      <summary>Can a group of 4 use 2 beds at each of two shelters?</summary>
      <p>
        Example only · All three shelters have confirmed their counts. Your shift stays unchanged.
      </p>
      <div aria-live="polite">
        <h3>
          {placed} of 12 fit ·{" "}
          {replanned ? "Every group stays together" : "Van 1 needs four beds together"}
        </h3>
        <p>
          {replanned
            ? "Send Van 3 to the two spare beds at Fatehpuri. That leaves all four beds at Yamuna Bazar for Van 1."
            : "Planning for Vans 2, 3 and 4 first leaves two beds at Fatehpuri and two at Yamuna Bazar. Neither can take Van 1."}
        </p>
        <ul>
          {remaining.map((site) => {
            const groups = routes.flatMap((id, i) => (id === site.id ? [i] : []));
            const free = replanned
              ? site.usable - groups.reduce((sum, i) => sum + sizes[i]!, 0)
              : site.free;
            return (
              <li key={site.id}>
                <strong>{site.name}</strong>
                <span>
                  {groups.map((i) => "Van " + (i + 1) + " (" + sizes[i] + ")").join(" + ")}
                </span>
                <b>{free === 0 ? "Full" : beds(free) + " free"}</b>
              </li>
            );
          })}
        </ul>
      </div>
      <button type="button" onClick={() => setReplanned(!replanned)}>
        {replanned ? "Show the original proposal" : "Replan before reserving"}
      </button>
      <p>
        Already reserved? Keep the existing holds. Van 1 waits until one shelter confirms four beds
        together.
      </p>
    </details>
  );
}
