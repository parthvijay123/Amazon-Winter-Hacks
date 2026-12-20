import type { Recovery } from "../domain/recovery.js";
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
