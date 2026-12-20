import { test } from "node:test";
import assert from "node:assert/strict";
import { execute } from "../src/domain/commands.js";
import { groupByShelter, planRush } from "../src/domain/rush.js";
import { startShift } from "../src/domain/shift.js";
import { MemoryStore } from "../src/store/memory.js";

const now = 10_000_000;
const initial = startShift("night", now);
const fresh = { ...initial, shelters: initial.shelters.map((s) => ({ ...s, reportedAt: now })) };
const sizes = [4, 3, 2, 3];

test("a simulated call unlocks five places and the joint plan avoids fragmenting capacity", () => {
  const before = planRush(initial, sizes, now);
  assert.equal(before.plan.people, 7);
  assert.equal(before.call?.site.id, "fatehpuri");
  assert.equal(before.call?.gain, 5);
  assert.ok(!before.plan.destinations.includes("fatehpuri"));
  const after = planRush(fresh, sizes, now);
  assert.deepEqual([after.inOrder, after.largestFirst, after.plan.people], [9, 10, 12]);
  assert.equal(after.plan.minutes, 26);
  assert.equal(after.call, undefined);
  assert.deepEqual(after.plan.destinations, ["yamuna", "fatehpuri", "fatehpuri", "motia"]);
  assert.equal(planRush(fresh, sizes, now + 900_000).plan.people, 0);
});

test("nearest-first strands the last group with one and two beds at different shelters", () => {
  const result = planRush(fresh, sizes, now);
  assert.deepEqual(result.nearestDestinations, ["fatehpuri", "motia", "yamuna", null]);
  assert.deepEqual(result.plan.destinations, ["yamuna", "fatehpuri", "fatehpuri", "motia"]);
  const before = planRush(initial, sizes, now);
  assert.deepEqual(before.nearestDestinations, ["yamuna", "motia", null, null]);
});

test("shelter breakdown keeps each van intact as an old report is confirmed", () => {
  const before = groupByShelter(sizes, planRush(initial, sizes, now).plan.destinations);
  assert.deepEqual(before.get(null), [{ van: 3, people: 2 }, { van: 4, people: 3 }]);
  assert.equal(before.has("fatehpuri"), false);

  const after = groupByShelter(sizes, planRush(fresh, sizes, now).plan.destinations);
  assert.deepEqual(after.get("fatehpuri"), [{ van: 2, people: 3 }, { van: 3, people: 2 }]);
  assert.deepEqual(after.get("yamuna"), [{ van: 1, people: 4 }]);
  assert.deepEqual(after.get("motia"), [{ van: 4, people: 3 }]);
  assert.equal(after.has(null), false);
});

test("prioritize the report with the highest marginal gain, even at a farther site", () => {
  const result = planRush(
    {
      ...initial,
      shelters: initial.shelters.map((s) => ({
        ...s,
        reportedAt: 0,
        confirmedPlaces: s.id === "fatehpuri" ? 2 : s.openingPlaces,
      })),
    },
    [4, 4],
    now,
  );
  assert.equal(result.call?.site.id, "yamuna");
  assert.equal(result.call?.gain, 4);
});

// Independent oracle: enumerate every four-digit base-4 assignment (0 = unplaced).
test("exact planner matches exhaustive search for all 625 four-van queues", () => {
  const fits = { inOrder: 0, largestFirst: 0, exact: 0 };
  const fullDemand = { queues: 0, inOrder: 0, largestFirst: 0, exact: 0 };
  const capacity = fresh.shelters.reduce((sum, site) => sum + site.openingPlaces, 0);
  for (let q = 0; q < 625; q++) {
    const queue = Array.from({ length: 4 }, (_, i) => 1 + (Math.floor(q / 5 ** i) % 5));
    const { plan, total, inOrder, largestFirst } = planRush(fresh, queue, now);
    let best = -1;
    // One person outweighs four groups. One group outweighs every possible trip minute.
    const score = (people: number, groups: number, minutes: number) =>
      people * 500 + groups * 50 - minutes;
    for (let code = 0; code < 256; code++) {
      const beds = [0, 0, 0];
      let people = 0,
        groups = 0,
        minutes = 0;
      for (const [i, n] of queue.entries()) {
        const site = (Math.floor(code / 4 ** i) % 4) - 1;
        if (site < 0) continue;
        beds[site] = beds[site]! + n;
        groups++;
        people += n;
        minutes += fresh.shelters[site]!.travelMinutes;
      }
      if (beds.every((n, i) => n <= fresh.shelters[i]!.openingPlaces))
        best = Math.max(best, score(people, groups, minutes));
    }
    assert.equal(score(plan.people, plan.groups, plan.minutes), best, queue.join(","));
    for (const site of fresh.shelters) {
      const used = queue.reduce((sum, n, i) => sum + (plan.destinations[i] === site.id ? n : 0), 0);
      assert.ok(used <= site.openingPlaces);
    }
    const grouped = groupByShelter(queue, plan.destinations);
    const placed = [...grouped].flatMap(([id, vans]) => id === null ? [] : vans);
    assert.equal(placed.reduce((sum, van) => sum + van.people, 0), plan.people);
    assert.equal(new Set(placed.map(group => group.van)).size, plan.groups);
    if (total === capacity) fullDemand.queues++;
    for (const sample of total === capacity ? [fits, fullDemand] : [fits]) {
      if (inOrder === total) sample.inOrder++;
      if (largestFirst === total) sample.largestFirst++;
      if (plan.people === total) sample.exact++;
    }
  }
  assert.deepEqual(fits, { inOrder: 229, largestFirst: 330, exact: 342 });
  assert.deepEqual(fullDemand, { queues: 85, inOrder: 26, largestFirst: 60, exact: 72 });
});

test("desk approval is bound to the precise snapshot, route and report freshness", async () => {
  const store = new MemoryStore();
  const { id } = await store.create("night", now);
  const report = {
    action: "report",
    requestId: "call",
    shelterId: "fatehpuri",
    places: 5,
    expectedVersion: 0,
  } as const;
  await execute(store, id, report, () => now);
  const dispatch = {
    action: "dispatch" as const,
    requestId: "go",
    expectedVersion: 1,
    sizes,
    destinations: ["yamuna", "fatehpuri", "fatehpuri", "motia"],
  };
  for (const change of [
    { expectedVersion: 0 },
    { destinations: ["motia", "fatehpuri", "yamuna", "motia"] },
    { sizes: [5, 5, 5, 5] },
  ]) {
    assert.equal(
      (await execute(store, id, { ...dispatch, ...change }, () => now)).error,
      "outdated_plan",
    );
  }
  assert.equal((await execute(store, id, dispatch, () => now + 11 * 60_000)).error, "outdated_plan");
  assert.equal((await store.read(id))?.holds.length, 0);
  assert.equal(await store.record(id, 2), undefined);
  const accepted = await execute(store, id, dispatch, () => now);
  assert.equal(accepted.shift?.holds.length, 4);
  assert.equal((await execute(store, id, dispatch, () => now)).replay, true);
  assert.equal(
    (await execute(store, id, { ...dispatch, requestId: "again", expectedVersion: 2 }, () => now)).error,
    "vans_assigned",
  );
  assert.equal((await store.record(id, 2))?.reservations.length, 4);
});
