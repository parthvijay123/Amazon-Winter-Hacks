import type { ShiftView } from "../api/handler.js";

type Event = ShiftView["activity"][number];
const localTime = new Intl.DateTimeFormat("en-GB", { timeStyle: "medium", timeZone: "Asia/Kolkata" });

function describe(event: Event) {
  if (event.action === "report") {
    return "Desk confirmed " + event.places + " usable " + (event.places === 1 ? "place" : "places");
  }
  if (event.action === "dispatch")
    return "Reserved " + event.people + " places for " + event.vans + " vans";
  const group = event.team.startsWith("Van ") ? event.team : "Team " + event.team;
  const count = event.people;
  if (event.action === "arrive") {
    return group + " checked in " + count + (count === 1 ? " person" : " people");
  }
  const verb = event.action === "hold" ? " held " : " released ";
  return group + verb + count + (count === 1 ? " bed" : " beds");
}

export function Activity({ shift, expanded }: { shift: ShiftView; expanded: boolean }) {
  if (!shift.activity?.length) return null;
  return (
    <details className="activity" open={expanded}>
      <summary>Shift activity</summary>
      <ol>
        {shift.activity.toReversed().map((event) => (
          <li key={event.version}>
            <span className="meta">
              {event.recordedAt ? localTime.format(event.recordedAt) + " IST" : "Earlier"}
            </span>
            <span>
              <strong>
                {event.action === "dispatch"
                  ? "Winter rush"
                  : shift.shelters.find((s) => s.id === event.shelterId)?.name}
              </strong>{" "}
              · {describe(event)}
            </span>
          </li>
        ))}
      </ol>
    </details>
  );
}
