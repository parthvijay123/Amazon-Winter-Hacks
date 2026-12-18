import { isDeepStrictEqual } from "node:util";
import { availability, holdLifetime, statusAt } from "./shift.js";
import type { Hold, Shift } from "./shift.js";

export type Command = { requestId: string } & (
  | { action: "hold"; team: string; shelterId: string; people: number }
  | { action: "release"; team: string; holdId: string }
  | { action: "arrive"; holdId: string }
);

interface Receipt {
  command: Command;
  holdId: string;
}

export interface StoredShift extends Shift {
  receipts: readonly Receipt[];
}

export interface ShiftStore {
  read(id: string): Promise<StoredShift | undefined>;
  replace(next: StoredShift, expectedVersion: number): Promise<boolean>;
}

function change(shift: Shift, cmd: Command, now: number): Hold | string {
  if (cmd.action === "hold") {
    const assigned = shift.holds.some(hold =>
      hold.team === cmd.team && ["held", "arrived"].includes(statusAt(hold, now))
    );
    if (assigned) return "team_assigned";
    const site = availability(shift, cmd.people, now).find(s => s.id === cmd.shelterId);
    if (!site) return "unknown_shelter";
    if (site.reason) return site.reason;

    return {
      id: site.id + "-" + (shift.version + 1),
      shelterId: site.id,
      team: cmd.team,
      people: cmd.people,
      status: "held",
      expiresAt: now + holdLifetime
    };
  }

  const hold = shift.holds.find(h => h.id === cmd.holdId);
  if (!hold) return "unknown_hold";
  if (cmd.action === "release" && hold.team !== cmd.team) return "wrong_team";
  if (statusAt(hold, now) !== "held") return "inactive";
  return { ...hold, status: cmd.action === "arrive" ? "arrived" : "released" };
}

// Receipts and capacity must be saved in the same conditional write.
export async function execute(store: ShiftStore, id: string, cmd: Command, clock = Date.now) {
  for (let attempt = 0; ; attempt++) {
    const shift = await store.read(id);
    if (!shift) return { error: "unknown_shift" } as const;
    const receipt = shift.receipts.find(r => r.command.requestId === cmd.requestId);
    if (receipt) {
      if (!isDeepStrictEqual(receipt.command, cmd)) return { error: "request_id_reused", shift };
      return { shift, holdId: receipt.holdId, replay: true };
    }

    const updated = change(shift, cmd, clock());
    if (typeof updated === "string") return { error: updated, shift };
    // After the second collision we only read to reconcile a duplicate command.
    if (attempt >= 2) return { error: "review_required", shift };
    if (shift.receipts.length >= 64) return { error: "shift_limit", shift };

    const next = {
      ...shift,
      version: shift.version + 1,
      holds: [...shift.holds.filter(h => h.id !== updated.id), updated],
      receipts: [...shift.receipts, { command: cmd, holdId: updated.id }]
    };
    if (await store.replace(next, shift.version)) {
      return { shift: next, holdId: updated.id, replay: false };
    }
  }
}
