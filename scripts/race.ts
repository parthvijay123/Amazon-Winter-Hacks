import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { execute } from "../src/domain/commands.js";
import type { ShiftStore } from "../src/domain/commands.js";
import { availability } from "../src/domain/shift.js";
import { createShift, ensureTable, record, shifts } from "../src/store/dynamo.js";

// Let every writer read version zero before any write can reach DynamoDB.
function synchronizeReads(writers: number): ShiftStore {
  let release!: () => void;
  const ready = new Promise<void>((resolve) => {
    release = resolve;
  });
  return {
    ...shifts,
    async read(id) {
      const snapshot = await shifts.read(id);
      if (--writers === 0) release();
      await ready;
      return snapshot;
    },
  };
}

await ensureTable();
const rounds = 20;
const writers = 10;
let accepted = 0;
let conflicts = 0;
for (let i = 0; i < rounds; i++) {
  const { id } = await createShift(randomUUID());
  const store = synchronizeReads(writers);
  const commands = Array.from({ length: writers }, (_, n) => ({
    requestId: randomUUID(),
    team: "van-" + n,
    action: "hold" as const,
    shelterId: "motia",
    people: 3,
  }));
  const results = await Promise.all(commands.map((cmd) => execute(store, id, cmd)));
  const winners = results.filter((r) => r.holdId && !r.replay);
  const rejected = results.filter((r) => r.error === "insufficient");
  assert.equal(winners.length, 1);
  assert.equal(rejected.length, writers - 1);
  const winner = commands[results.findIndex((r) => r.holdId)];
  assert.ok(winner);
  const retry = await execute(shifts, id, winner);
  assert.equal(retry.replay, true);
  assert.equal(retry.holdId, winners[0]?.holdId);
  const saved = await shifts.read(id);
  assert.ok(saved);
  assert.equal(saved.version, 1);
  assert.equal(saved.holds.length, 1);
  assert.equal(saved.holds[0]?.team, winner.team);
  const sites = availability(saved, 3, Date.now());
  assert.equal(sites.find((s) => s.id === "motia")?.free, 0);
  assert.ok(sites.every((s) => s.free >= 0));
  accepted += winners.length;
  conflicts += rejected.length;
}
console.log("DynamoDB Local", { rounds, writers, accepted, conflicts, verifiedRetries: rounds });

// Competing desks approve different van orders against the same report.
for (let i = 0; i < 10; i++) {
  const { id } = await createShift(randomUUID());
  const report = await execute(shifts, id, {
    action: "report",
    requestId: randomUUID(),
    shelterId: "fatehpuri",
    places: 5,
    expectedVersion: 0,
  });
  assert.ok(!report.error);
  const store = synchronizeReads(2);
  const commands = [
    { sizes: [4, 3, 2, 3], destinations: ["yamuna", "fatehpuri", "fatehpuri", "motia"] },
    { sizes: [2, 3, 4, 3], destinations: ["fatehpuri", "fatehpuri", "yamuna", "motia"] },
  ].map((plan) => ({
    ...plan,
    action: "dispatch" as const,
    requestId: randomUUID(),
    expectedVersion: 1,
  }));
  const results = await Promise.all(commands.map((cmd) => execute(store, id, cmd)));
  assert.equal(results.filter((r) => r.error === "outdated_plan").length, 1);
  const winner = commands[results.findIndex((r) => r.replay === false)];
  assert.ok(winner);
  const saved = await shifts.read(id);
  const issued = await record(id, 2);
  assert.ok(saved && issued);
  assert.equal(saved.version, 2);
  assert.equal(saved.holds.length, 4);
  assert.deepEqual(
    saved.holds.map((h) => h.people),
    winner.sizes,
  );
  assert.deepEqual(
    issued.reservations.map((r) => r.shelterId),
    winner.destinations,
  );
  assert.deepEqual(
    issued.reservations.map((r) => r.id),
    saved.holds.map((h) => h.id),
  );
  assert.ok(availability(saved, 1, Date.now()).every((s) => s.free === 0));
  assert.equal((await execute(shifts, id, winner)).replay, true);
  assert.equal(await record(id, 3), undefined);
}
console.log(
  "10 competing dispatches passed. Each saved one complete four-van plan and matching record.",
);
