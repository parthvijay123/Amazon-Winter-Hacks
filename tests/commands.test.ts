import assert from "node:assert/strict";
import { test } from "node:test";
import { execute } from "../src/domain/commands.js";
import type { Command, ShiftStore, StoredShift } from "../src/domain/commands.js";
import { availability, holdLifetime, startShift } from "../src/domain/shift.js";

function memoryStore(): ShiftStore {
  let current: StoredShift = { ...startShift("night", 0), receipts: [] };
  return {
    async read() { return current; },
    async replace(next, version) {
      if (current.version !== version) return false;
      current = next;
      return true;
    }
  };
}

const a = { action: "hold", requestId: "a", team: "A", shelterId: "neem", people: 3 } as const;
const b = { ...a, requestId: "b", team: "B" };
const run = (store: ShiftStore, cmd: Command, now = 0) => execute(store, "night", cmd, () => now);

test("competing requests leave one winner and a whole-group alternative", async () => {
  const store = memoryStore();
  const results = await Promise.all([run(store, a), run(store, b)]);
  assert.equal(results.filter(r => r.holdId).length, 1);
  const loser = results.find(r => r.error === "insufficient");
  assert.ok(loser?.shift);
  assert.equal(availability(loser.shift, 3, 0)[0]?.id, "gulmohar");
});

test("a concurrent write at another shelter is retried", async () => {
  const store = memoryStore();
  const results = await Promise.all([run(store, a), run(store, { ...b, shelterId: "gulmohar" })]);
  assert.ok(results.every(r => r.holdId));
  assert.equal((await store.read("night"))?.version, 2);
});

test("retry after lost response returns the same reference with current status", async () => {
  const store = memoryStore();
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
  const store = memoryStore();
  const { holdId } = await run(store, a);
  assert.ok(holdId);
  assert.equal((await run(store, { ...a, requestId: "again" })).error, "team_assigned");
  const release = { action: "release", team: "A", holdId, requestId: "r" } as const;
  assert.equal((await run(store, { ...release, team: "B" })).error, "wrong_team");
  const results = await Promise.all([run(store, release), run(store, { action: "arrive", holdId, requestId: "d" })]);
  assert.equal(results.filter(r => r.error === "inactive").length, 1);
  assert.equal((await store.read("night"))?.version, 2);
});

test("no arrival at the expiry boundary and no hold on a stale report", async () => {
  const store = memoryStore();
  const { holdId } = await run(store, a);
  assert.ok(holdId);
  assert.equal((await run(store, { action: "arrive", holdId, requestId: "d" }, holdLifetime)).error, "inactive");
  assert.equal((await run(store, b, holdLifetime)).error, "verify");
});
