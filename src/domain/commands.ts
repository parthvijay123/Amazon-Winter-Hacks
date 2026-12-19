import { isDeepStrictEqual } from "node:util";
import { hasActiveVans, planRush, validQueue } from "./rush.js";
import { availability, holdLifetime, statusAt } from "./shift.js";
import type { Hold, Shift } from "./shift.js";

export type Command = { requestId: string } & (
  | { action: "dispatch"; sizes: number[]; destinations: string[]; expectedVersion: number }
  | { action: "hold"; team: string; shelterId: string; people: number }
  | { action: "release"; team: string; holdId: string }
  | { action: "arrive"; holdId: string }
  | { action: "report"; shelterId: string; places: number; expectedVersion: number }
);

interface Receipt {
  command: Command;
  holdId?: string;
  recordedAt: number;
}

export interface StoredShift extends Shift {
  receipts: readonly Receipt[];
}

export interface ShiftStore {
  read(id: string): Promise<StoredShift | undefined>;
  replace(next: StoredShift, expectedVersion: number): Promise<boolean>;
}

type Report = Extract<Command, { action: "report" }>;

function reportCapacity(shift: Shift, cmd: Report, now: number) {
  // Never silently apply a count entered against an older desk view.
  if (cmd.expectedVersion !== shift.version) return "outdated_report";
  const site = availability(shift, 1, now).find((s) => s.id === cmd.shelterId);
  if (!site) return "unknown_shelter";
  if (!Number.isSafeInteger(cmd.places) || cmd.places < 0 || cmd.places > site.openingPlaces) {
    return "invalid_capacity";
  }
  if (cmd.places < site.held + site.arrived) return "places_committed";

  return {
    shelters: shift.shelters.map((s) =>
      s.id === site.id ? { ...s, reportedAt: now, confirmedPlaces: cmd.places } : s,
    ),
  };
}

type Dispatch = Extract<Command, { action: "dispatch" }>;

function reservations(command: Dispatch, version: number) {
  return command.destinations.map((shelterId, index) => ({
    id: [shelterId, version, index + 1].join("-"),
    shelterId,
    team: "Van " + (index + 1),
    people: command.sizes[index]!,
  }));
}

// Historical instructions as issued, independent of subsequent check-ins and releases.
export function manifest(shift: StoredShift, version: number) {
  const receipt = shift.receipts[version - 1];
  if (receipt?.command.action !== "dispatch") return;
  return {
    simulation: true,
    shiftId: shift.id,
    version,
    issuedAt: receipt.recordedAt,
    expiresAt: receipt.recordedAt + holdLifetime,
    reservations: reservations(receipt.command, version),
  };
}
export type Manifest = NonNullable<ReturnType<typeof manifest>>;

function dispatch(shift: Shift, command: Dispatch, now: number) {
  if (command.expectedVersion !== shift.version) return "outdated_plan";
  if (!validQueue(command.sizes)) return "invalid_queue";
  if (hasActiveVans(shift, now)) return "vans_assigned";
  // A report or hold may expire without a version change. Never silently reroute.
  const { plan, total } = planRush(shift, command.sizes, now);
  if (plan.people !== total || !isDeepStrictEqual(plan.destinations, command.destinations))
    return "outdated_plan";
  const added = reservations(command, shift.version + 1).map((r) => ({
    ...r,
    status: "held" as const,
    expiresAt: now + holdLifetime,
  }));
  return { changes: { shelters: shift.shelters, holds: [...shift.holds, ...added] } };
}

function changeHold(shift: Shift, cmd: Exclude<Command, Report | Dispatch>, now: number): Hold | string {
  if (cmd.action === "hold") {
    const assigned = shift.holds.some(
      (hold) => hold.team === cmd.team && ["held", "arrived"].includes(statusAt(hold, now)),
    );
    if (assigned) return "team_assigned";
    const site = availability(shift, cmd.people, now).find((s) => s.id === cmd.shelterId);
    if (!site) return "unknown_shelter";
    if (site.reason) return site.reason;

    return {
      id: site.id + "-" + (shift.version + 1),
      shelterId: site.id,
      team: cmd.team,
      people: cmd.people,
      status: "held",
      expiresAt: now + holdLifetime,
    };
  }

  const hold = shift.holds.find((h) => h.id === cmd.holdId);
  if (!hold) return "unknown_hold";
  if (cmd.action === "release" && hold.team !== cmd.team) return "wrong_team";
  if (statusAt(hold, now) !== "held") return "inactive";
  return { ...hold, status: cmd.action === "arrive" ? "arrived" : "released" };
}

function apply(
  shift: Shift,
  command: Command,
  now: number,
):
  | string
  | {
      changes: Pick<Shift, "holds" | "shelters">;
      holdId?: string;
    } {
  if (command.action === "dispatch") return dispatch(shift, command, now);
  if (command.action === "report") {
    const report = reportCapacity(shift, command, now);
    if (typeof report === "string") return report;
    return { changes: { ...report, holds: shift.holds } };
  }
  const hold = changeHold(shift, command, now);
  if (typeof hold === "string") return hold;
  const holds = [...shift.holds.filter((h) => h.id !== hold.id), hold];
  return { changes: { holds, shelters: shift.shelters }, holdId: hold.id };
}

// Receipts and capacity must be saved in the same conditional write.
export async function execute(store: ShiftStore, id: string, cmd: Command, clock = Date.now) {
  for (let attempt = 0; ; attempt++) {
    const shift = await store.read(id);
    if (!shift) return { error: "unknown_shift" } as const;
    const receipt = shift.receipts.find((r) => r.command.requestId === cmd.requestId);
    if (receipt) {
      if (!isDeepStrictEqual(receipt.command, cmd)) return { error: "request_id_reused", shift };
      return { shift, holdId: receipt.holdId, replay: true };
    }

    const now = clock();
    const updated = apply(shift, cmd, now);
    if (typeof updated === "string") return { error: updated, shift };
    // After the second collision we only read to reconcile a duplicate command.
    if (attempt >= 2) return { error: "review_required", shift };
    if (shift.receipts.length >= 64) return { error: "shift_limit", shift };

    const { changes, ...result } = updated;
    const next: StoredShift = {
      ...shift,
      ...changes,
      version: shift.version + 1,
      receipts: [...shift.receipts, { command: cmd, recordedAt: now, ...result }],
    };
    if (await store.replace(next, shift.version)) {
      return { shift: next, holdId: result.holdId, replay: false };
    }
  }
}
