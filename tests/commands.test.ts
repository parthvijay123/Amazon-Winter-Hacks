import assert from "node:assert/strict";
import { test } from "node:test";
import { execute } from "../src/domain/commands.js";
import type { Command, ShiftStore } from "../src/domain/commands.js";
import { availability, holdLifetime } from "../src/domain/shift.js";

import { MemoryStore } from "../src/store/memory.js";

async function memoryStore() {
  const store = new MemoryStore();
  await store.create("night", 0);
  return store;
}

const a = { action: "hold", requestId: "a", team: "A", shelterId: "motia", people: 3 } as const;
const b = { ...a, requestId: "b", team: "B" };
const run = (store: ShiftStore, cmd: Command, now = 0) => execute(store, "night", cmd, () => now);

test("competing requests leave one winner and a whole-group alternative", async () => {
  const store = await memoryStore();
  const results = await Promise.all([run(store, a), run(store, b)]);
  assert.equal(results.filter((r) => r.holdId).length, 1);
  const loser = results.find((r) => r.error === "insufficient");
  assert.ok(loser?.shift);
  assert.equal(availability(loser.shift, 3, 0)[0]?.id, "yamuna");
});

test("a concurrent write at another shelter is retried", async () => {
  const store = await memoryStore();
  const results = await Promise.all([run(store, a), run(store, { ...b, shelterId: "yamuna" })]);
  assert.ok(results.every((r) => r.holdId));
  assert.equal((await store.read("night"))?.version, 2);
});

test("retry after lost response returns the same reference with current status", async () => {
  const store = await memoryStore();
  const first = await run(store, a);
  assert.ok(first.holdId);
  await run(store, { action: "arrive", holdId: first.holdId, requestId: "desk" }, holdLifetime - 1);
  const replay = await run(store, a, holdLifetime);
  assert.equal(replay.replay, true);
  assert.equal(replay.holdId, first.holdId);
  assert.equal(replay.shift?.holds[0]?.status, "arrived");
  assert.equal(replay.shift?.version, 2);
  assert.equal((await run(store, { ...a, people: 2 })).error, "request_id_reused");
});

test("one team cannot book twice or release another team's hold", async () => {
  const store = await memoryStore();
  const { holdId } = await run(store, a);
  assert.ok(holdId);
  assert.equal((await run(store, { ...a, requestId: "again" })).error, "team_assigned");
  const release = { action: "release", team: "A", holdId, requestId: "r" } as const;
  assert.equal((await run(store, { ...release, team: "B" })).error, "wrong_team");
  const results = await Promise.all([
    run(store, release),
    run(store, { action: "arrive", holdId, requestId: "d" }),
  ]);
  assert.equal(results.filter((r) => r.error === "inactive").length, 1);
  assert.equal((await store.read("night"))?.version, 2);
});

test("no arrival at the expiry boundary and no hold on a stale report", async () => {
  const store = await memoryStore();
  const { holdId } = await run(store, a);
  assert.ok(holdId);
  assert.equal(
    (await run(store, { action: "arrive", holdId, requestId: "d" }, holdLifetime)).error,
    "inactive",
  );
  assert.equal((await run(store, b, holdLifetime)).error, "verify");
});

test("two deliveries of the same command receive one shared reference", async () => {
  const store = await memoryStore();
  const [first, second] = await Promise.all([run(store, a), run(store, a)]);
  assert.ok(first.holdId);
  assert.equal(second.holdId, first.holdId);
  assert.notEqual(first.replay, second.replay);
  assert.equal((await store.read("night"))?.holds.length, 1);
});

test("persistent contention asks for review after two attempted writes", async () => {
  const store = await memoryStore();
  let attempts = 0;
  store.replace = async () => {
    attempts++;
    return false;
  };
  assert.equal((await run(store, a)).error, "review_required");
  assert.equal(attempts, 2);
  assert.equal((await store.read("night"))?.holds.length, 0);
});

const report = {
  action: "report",
  shelterId: "fatehpuri",
  places: 5,
  expectedVersion: 0,
  requestId: "desk-count",
} as const;

test("a desk count restores a whole-group match and replay cannot extend freshness", async () => {
  const store = await memoryStore();
  const initial = await store.read("night");
  assert.ok(initial);
  assert.ok(availability(initial, 5, 0).every((site) => site.reason));
  await run(store, report, 100);
  const replay = await run(store, report, 900_100);
  assert.ok(replay.replay && replay.shift);
  assert.equal(replay.shift.version, 1);
  assert.equal(availability(replay.shift, 5, 100)[0]?.reason, null);
  assert.equal(availability(replay.shift, 5, 100)[0]?.id, "fatehpuri");
  assert.ok(availability(replay.shift, 5, 900_100).every((site) => site.reason));
});

test("a lower count blocks old offers and zero closes a shelter to holds", async () => {
  const store = await memoryStore();
  const lower = { ...report, shelterId: "motia", places: 2 };
  await run(store, lower);
  assert.equal((await run(store, a)).error, "insufficient");
  await run(store, { ...lower, requestId: "close", expectedVersion: 1, places: 0 });
  assert.equal((await run(store, { ...a, people: 1 })).error, "insufficient");
  assert.equal(
    (await run(store, { ...lower, requestId: "more", expectedVersion: 2, places: 4 })).error,
    "invalid_capacity",
  );
});

test("a count includes held and arrived places exactly once", async () => {
  const store = await memoryStore();
  const { holdId } = await run(store, { ...a, people: 2 });
  assert.ok(holdId);
  const count = { ...report, shelterId: "motia", expectedVersion: 1, places: 1 };
  assert.equal((await run(store, count)).error, "places_committed");
  const accepted = await run(store, { ...count, places: 2 });
  assert.ok(accepted.shift);
  assert.equal(availability(accepted.shift, 1, 0).find((s) => s.id === "motia")?.free, 0);
  await run(store, { action: "arrive", holdId, requestId: "check-in" });
  assert.equal(
    (await run(store, { ...count, requestId: "after", expectedVersion: 3 })).error,
    "places_committed",
  );
});

test("concurrent desk reports require a fresh decision from the second writer", async () => {
  const store = await memoryStore();
  const results = await Promise.all([
    run(store, report),
    run(store, { ...report, places: 2, requestId: "other" }),
  ]);
  assert.equal(results.filter((r) => r.error === "outdated_report").length, 1);
  assert.equal((await store.read("night"))?.version, 1);
});
