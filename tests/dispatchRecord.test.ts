import assert from "node:assert/strict";
import { test } from "node:test";
import { dispatchCounts, matchReservations } from "../src/domain/dispatchRecord.js";
import { execute } from "../src/domain/commands.js";
import { holdLifetime, statusAt } from "../src/domain/shift.js";
import { MemoryStore } from "../src/store/memory.js";

const dispatch = { version: 2, vans: 4 };

async function handoff() {
  const db = new MemoryStore();
  const { id } = await db.create("desk", 0);
  await execute(db, id, {
    action: "report", requestId: "count", shelterId: "fatehpuri", places: 5, expectedVersion: 0,
  }, () => 0);
  const approved = await execute(db, id, {
    action: "dispatch", requestId: "reserve", expectedVersion: 1,
    sizes: [4, 3, 2, 3], destinations: ["yamuna", "fatehpuri", "fatehpuri", "motia"],
  }, () => 0);
  const record = await db.record(id, dispatch.version);
  assert.ok(record && approved.shift);
  return { db, id, record, shift: approved.shift };
}

test("check-in, release and expiry account for all twelve people in the original order", async () => {
  const { db, id, record } = await handoff();
  const [one, two] = record.reservations;
  assert.ok(one && two);
  await execute(db, id, { action: "arrive", requestId: "in", holdId: one.id }, () => 1);
  await execute(db, id, {
    action: "release", requestId: "out", holdId: two.id, team: two.team,
  }, () => 2);
  const shift = await db.read(id);
  assert.ok(shift);
  const rows = matchReservations(record, shift, dispatch);
  assert.ok(rows);
  assert.deepEqual(rows.map((h) => h.status), ["arrived", "released", "held", "held"]);
  assert.deepEqual(dispatchCounts(shift, 12, 2), { incoming: 5, arrived: 4, unheld: 3 });
  assert.deepEqual(dispatchCounts(shift, 12, holdLifetime), { incoming: 0, arrived: 4, unheld: 8 });
  assert.deepEqual(rows.map((h) => statusAt(h, holdLifetime)), ["arrived", "released", "expired", "expired"]);
  assert.deepEqual(await db.record(id, 2), record);
});

test("ignore other teams and old reservations with reused van numbers", async () => {
  const { shift, record } = await handoff();
  const van = shift.holds[0]!;
  const holds = [
    { ...van, id: "yamuna-1-1", status: "released" as const },
    { ...van, id: "motia-3", team: "B", people: 1 },
    ...shift.holds,
  ];
  const current = { ...shift, holds };
  assert.deepEqual(dispatchCounts(current, 12, 1), { incoming: 12, arrived: 0, unheld: 0 });
  assert.deepEqual(matchReservations(record, current, dispatch), shift.holds);
});

test("hide an incomplete, duplicated or unrelated dispatch record", async () => {
  const { shift, record } = await handoff();
  const rows = record.reservations;
  for (const change of [
    { version: 3 },
    { shiftId: "another" },
    { reservations: rows.slice(1) },
    { reservations: [rows[1]!, ...rows.slice(1)] },
    { reservations: [{ ...rows[0]!, people: 1 }, ...rows.slice(1)] },
  ]) {
    assert.equal(matchReservations({ ...record, ...change }, shift, dispatch), undefined);
  }
});
