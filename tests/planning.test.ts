import assert from "node:assert/strict";
import { test } from "node:test";
import { compareGroups } from "../src/domain/planning.js";
import { availability, startShift } from "../src/domain/shift.js";
import { execute } from "../src/domain/commands.js";
import { MemoryStore } from "../src/store/memory.js";

async function freshShift() {
  const store = new MemoryStore();
  await store.create("winter", 0);
  const result = await execute(
    store,
    "winter",
    {
      action: "report",
      shelterId: "fatehpuri",
      places: 5,
      requestId: "confirmed",
      expectedVersion: 0,
    },
    () => 0,
  );
  assert.ok(result.shift);
  return result.shift;
}

test("three can use Motia Khan and leave the only five-place option open", async () => {
  const shift = await freshShift();
  const before = structuredClone(shift);
  const plan = compareGroups(shift, 3, 5, 0);
  assert.equal(plan.first?.id, "fatehpuri");
  assert.equal(plan.second, undefined);
  assert.equal(plan.joint?.first.id, "motia");
  assert.equal(plan.joint?.second.id, "fatehpuri");
  assert.equal(plan.joint?.minutes, 11);
  assert.deepEqual(shift, before);
  assert.equal(compareGroups(shift, 3, 5, 900_000).joint, undefined);
});

test("a shared site must have room for both groups after active holds", () => {
  const shift = startShift("winter", 0);
  shift.holds = [
    { id: "motia-1", shelterId: "motia", team: "earlier", people: 1, status: "held", expiresAt: 100 },
  ];
  const split = compareGroups(shift, 2, 1, 99);
  assert.equal(split.joint?.minutes, 18);
  const shared = compareGroups(shift, 2, 1, 100);
  assert.equal(shared.joint?.minutes, 14);
  assert.equal(shared.joint?.first.id, shared.joint?.second.id);
  assert.equal(compareGroups(shift, 5, 2, 100).second?.id, "motia");
  assert.throws(() => compareGroups(shift, 0, 1, 0), RangeError);
  assert.throws(() => compareGroups(shift, 1, 13, 0), RangeError);
});

test("compare every ordered pair from 1 to 5 before and after the desk report", async () => {
  for (const shift of [startShift("winter", 0), await freshShift()]) {
    let nearest = 0;
    let largerFirst = 0;
    let joint = 0;
    for (let a = 1; a <= 5; a++) {
      for (let b = 1; b <= 5; b++) {
        const plan = compareGroups(shift, a, b, 0);
        if (plan.first && plan.second) nearest++;
        const bigger = compareGroups(shift, Math.max(a, b), Math.min(a, b), 0);
        if (bigger.first && bigger.second) largerFirst++;
        if (plan.joint) joint++;
        // Independent check: apply each possible first hold, then rerank for the second.
        const totals = availability(shift, a, 0)
          .filter((s) => !s.reason)
          .flatMap((site) => {
            const held = {
              id: "first",
              shelterId: site.id,
              team: "A",
              people: a,
              status: "held" as const,
              expiresAt: 1,
            };
            const remaining = { ...shift, holds: [...shift.holds, held] };
            return availability(remaining, b, 0)
              .filter((s) => !s.reason)
              .map((s) => site.travelMinutes + s.travelMinutes);
          });
        assert.equal(plan.joint?.minutes, totals.length ? Math.min(...totals) : undefined);
      }
    }
    const counts = { nearest, largerFirst, joint };
    console.log(shift.version ? "Fatehpuri confirmed" : "Fatehpuri stale", counts);
    assert.deepEqual(
      counts,
      shift.version
        ? { nearest: 20, largerFirst: 24, joint: 24 }
        : { nearest: 15, largerFirst: 15, joint: 15 },
    );
  }
});
