import { test } from "node:test";
import assert from "node:assert/strict";
import { execute } from "../src/domain/commands.js";
import { reviewRush } from "../src/domain/recovery.js";
import { startShift, type Shift } from "../src/domain/shift.js";
import { MemoryStore } from "../src/store/memory.js";

const now = 10_000_000;
const initial = startShift("night", now);
const fresh = { ...initial, shelters: initial.shelters.map((s) => ({ ...s, reportedAt: now })) };
const equalGroups = [3, 3, 3, 3];
const mixed = [4, 3, 2, 3];

test("three spare beds across two shelters cannot take the fourth van together", () => {
  const { recovery, plan } = reviewRush(fresh, equalGroups, now);
  assert.ok(recovery);
  assert.equal(plan.people, 9);
  assert.equal(recovery.shortage, 0);
  assert.deepEqual(recovery.waiting, [{ van: 4, people: 3 }]);
  assert.deepEqual(
    recovery.remaining.map((s) => s.free! - s.assigned),
    [2, 0, 1],
  );
  assert.equal(recovery.minimum?.site.id, "fatehpuri");
  assert.equal(recovery.minimum?.extra, 1);
  assert.equal(recovery.minimum?.usable, 6);
  assert.equal(recovery.recheck, undefined);
  assert.equal(reviewRush(fresh, mixed, now).recovery, undefined);
});

test("distinguish a shortage from the extra beds needed at a single site", () => {
  const { recovery } = reviewRush(fresh, [5, 5, 3], now);
  assert.equal(recovery?.shortage, 1);
  assert.equal(recovery?.minimum?.site.id, "yamuna");
  assert.equal(recovery?.minimum?.extra, 1);
  assert.equal(recovery?.recheck, undefined);
  // With one bed missing overall, a group of seven still needs two more at the largest site.
  const larger = reviewRush(fresh, [7, 3, 3], now);
  assert.equal(larger.recovery?.shortage, 1);
  assert.equal(larger.recovery?.minimum?.extra, 2);
});

test("a stale site is excluded until verified and an unhelpful call is skipped", () => {
  const { call, recovery } = reviewRush(initial, mixed, now);
  assert.equal(recovery?.available, 7);
  assert.equal(recovery?.remaining.find((s) => s.id === "fatehpuri")?.free, null);
  assert.equal(recovery?.recheck?.usable, 5);
  assert.equal(call?.gain, 5);
  assert.equal(reviewRush(initial, [6, 6], now).call, undefined);
  assert.equal(reviewRush(fresh, mixed, now + 900_000).recovery?.available, 0);
});

test("hold expiry changes the recheck threshold while arrivals stay committed", () => {
  const shift: Shift = {
    ...initial,
    holds: [
      { id: "a", team: "A", shelterId: "fatehpuri", people: 1, status: "held", expiresAt: now + 1 },
      { id: "b", team: "B", shelterId: "fatehpuri", people: 1, status: "arrived", expiresAt: now },
    ],
  };
  const sizes = [4, 4, 3];
  assert.equal(reviewRush(shift, sizes, now).recovery?.recheck, undefined);
  assert.equal(reviewRush(shift, sizes, now + 1).recovery?.recheck?.usable, 5);
});

test("a possible recheck takes priority over a smaller increase outside a shift limit", () => {
  // One more bed at Yamuna Bazar would exceed its limit of four. Restoring the two
  // missing beds at Fatehpuri fits all three vans within the opening allocation.
  const lowered = {
    ...fresh,
    shelters: fresh.shelters.map((s) => (s.id === "fatehpuri" ? { ...s, confirmedPlaces: 3 } : s)),
  };
  const { recovery } = reviewRush(lowered, [5, 3, 2], now);
  assert.ok(recovery);
  assert.equal(recovery.recheck?.site.id, "fatehpuri");
  assert.equal(recovery.minimum?.site.id, "yamuna");
  assert.equal(recovery.minimum?.extra, 1);
  assert.equal(recovery.recheck?.extra, 2);
  assert.equal(recovery.recheck?.usable, 5);
});

test("a changed count requires a new review and hypothetical beds cannot be dispatched", async () => {
  const store = new MemoryStore();
  const { id } = await store.create("night", now);
  const report = { action: "report", shelterId: "fatehpuri", expectedVersion: 0 } as const;
  await execute(store, id, { ...report, requestId: "one", places: 5 }, () => now);
  const before = structuredClone(await store.read(id));
  assert.ok(before);
  const snapshot = await store.read(id);
  assert.ok(snapshot);
  const approved = reviewRush(snapshot, mixed, now);
  reviewRush(snapshot, equalGroups, now);
  assert.deepEqual(await store.read(id), before);

  const dispatch = {
    action: "dispatch" as const,
    requestId: "extra",
    expectedVersion: 1,
    sizes: equalGroups,
    destinations: ["fatehpuri", "motia", "yamuna", "fatehpuri"],
  };
  const impossible = await execute(store, id, dispatch, () => now);
  assert.equal(impossible.error, "outdated_plan");
  const changed = await execute(
    store,
    id,
    {
      ...report,
      requestId: "two",
      places: 4,
      expectedVersion: 1,
    },
    () => now,
  );
  assert.ok(changed.shift);
  const stale = await execute(
    store,
    id,
    {
      ...dispatch,
      requestId: "late",
      sizes: mixed,
      destinations: approved.plan.destinations.filter((site) => site !== null),
    },
    () => now,
  );
  assert.equal(stale.error, "outdated_plan");
  const { recovery } = reviewRush(changed.shift, mixed, now);
  assert.equal(recovery?.recheck?.site.id, "fatehpuri");
  assert.equal(recovery?.recheck?.usable, 5);
  assert.equal((await store.read(id))?.holds.length, 0);
  assert.equal((await store.read(id))?.version, 2);
});

// Enumerate complete assignments independently. Only one site may exceed its limit.
function minimumExtra(sizes: number[]) {
  let minimum = Infinity;
  for (let code = 0; code < 3 ** sizes.length; code++) {
    const used = [0, 0, 0];
    for (const [van, size] of sizes.entries()) {
      const site = Math.floor(code / 3 ** van) % 3;
      used[site] = used[site]! + size;
    }
    const excess = used.map((n, i) => n - fresh.shelters[i]!.openingPlaces).filter((n) => n > 0);
    if (excess.length <= 1) minimum = Math.min(minimum, excess[0] ?? 0);
  }
  return minimum;
}

test("minimum one-site expansion matches exhaustive assignments for all 625 four-van queues", () => {
  for (let q = 0; q < 625; q++) {
    const sizes = Array.from({ length: 4 }, (_, i) => 1 + (Math.floor(q / 5 ** i) % 5));
    const { recovery } = reviewRush(fresh, sizes, now);
    assert.equal(recovery?.minimum?.extra ?? 0, minimumExtra(sizes), sizes.join(","));
  }
});
