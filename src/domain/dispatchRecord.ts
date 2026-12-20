import type { Manifest } from "./commands.js";
import { statusAt, type Hold, type Shift } from "./shift.js";

export function dispatchCounts(shift: Shift, people: number, now: number) {
  // Earlier dispatches must be fully released or expired before another can start.
  let incoming = 0;
  let arrived = 0;
  for (const hold of shift.holds) {
    if (!hold.team.startsWith("Van ")) continue;
    const status = statusAt(hold, now);
    if (status === "held") incoming += hold.people;
    if (status === "arrived") arrived += hold.people;
  }
  return { incoming, arrived, unheld: people - incoming - arrived };
}

// Van numbers repeat across dispatches. Only the issued reference identifies a hold.
export function matchReservations(
  record: Manifest,
  shift: Shift,
  dispatch: { version: number; vans: number },
) {
  if (
    record.shiftId !== shift.id ||
    record.version !== dispatch.version ||
    !Array.isArray(record.reservations) ||
    record.reservations.length !== dispatch.vans
  ) return;

  const matches: Hold[] = [];
  for (const entry of record.reservations) {
    const hold = shift.holds.find((h) => h.id === entry?.id);
    if (
      !hold ||
      matches.includes(hold) ||
      hold.team !== entry.team ||
      hold.shelterId !== entry.shelterId ||
      hold.people !== entry.people
    ) return;
    matches.push(hold);
  }
  return matches;
}
