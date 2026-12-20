import assert from "node:assert/strict";
import { test } from "node:test";
import { execute } from "../src/domain/commands.js";
import { splitBedExample } from "../src/domain/recovery.js";
import { availability, startShift } from "../src/domain/shift.js";
import { MemoryStore } from "../src/store/memory.js";

test("the example keeps all three shelters and four vans in the regular shift", () => {
  const { sizes, remaining } = splitBedExample();
  assert.deepEqual(sizes, [4, 3, 2, 3]);
  assert.deepEqual(
    remaining.map((s) => s.id),
    startShift("standard", 0).shelters.map((s) => s.id),
  );
  assert.deepEqual(
    remaining.map((s) => s.free),
    [2, 0, 2],
  );
});

test("the last four people cannot use two pairs of spare beds", () => {
  const { waiting } = splitBedExample();
  assert.equal(waiting.people, 0);
  assert.deepEqual(waiting.destinations, [null]);
});

test("before approval a single change to Van 3 frees all four beds for Van 1", () => {
  const { proposed, plan } = splitBedExample();
  assert.deepEqual(proposed, [null, "fatehpuri", "yamuna", "motia"]);
  assert.deepEqual(plan.destinations, ["yamuna", "fatehpuri", "fatehpuri", "motia"]);
  assert.equal(plan.people, 12);
});

test("the two teams cannot combine or move committed beds to fit four", async () => {
  const store = new MemoryStore();
  const now = 10_000_000;
  const { id } = await store.create("normal", now);
  const count = await execute(
    store,
    id,
    {
      action: "report",
      requestId: "reduce",
      expectedVersion: 0,
      shelterId: "motia",
      places: 2,
    },
    () => now,
  );
  assert.equal(count.error, undefined);
  const first = await execute(
    store,
    id,
    {
      action: "hold",
      requestId: "pair",
      team: "A",
      shelterId: "yamuna",
      people: 2,
    },
    () => now,
  );
  assert.ok(first.shift);
  const sites = availability(first.shift, 4, now);
  assert.deepEqual(
    sites.filter((s) => s.reason !== "verify").map((s) => s.free),
    [2, 2],
  );
  for (const shelterId of ["motia", "yamuna"]) {
    const result = await execute(
      store,
      id,
      {
        action: "hold",
        requestId: "four-" + shelterId,
        team: "B",
        shelterId,
        people: 4,
      },
      () => now,
    );
    assert.equal(result.error, "insufficient");
  }
  assert.deepEqual(await store.read(id), first.shift);
});
