import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

async function throughHttp(path, input) {
  return fetch("http://127.0.0.1:5173/api/shifts" + path, {
    method: input ? "POST" : "GET",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
    signal: AbortSignal.timeout(path.endsWith("/commands") ? 30_000 : 125_000),
  });
}

const send = process.argv.includes("--sam-events")
  ? (await import("./sam-events.mjs")).invoke
  : throughHttp;

async function request(path, input, expected = 200) {
  const response = await send(path, input);
  if (!response.headers.get("content-type")?.includes("application/json")) {
    throw new Error("Expected a JSON response (HTTP " + response.status + "). Check the API terminal.");
  }
  const data = await response.json();
  assert.equal(response.status, expected, data.error);
  assert.ok(!("receipts" in data.shift));
  if (input?.requestId) {
    assert.equal(data.requestId, input.requestId);
    const outcome = data.error ?? (data.replay ? "replay" : "accepted");
    console.log(input.action.padEnd(8), data.requestId, outcome, "v" + data.shift.version);
  }
  return data;
}

const { shift } = await request("", {}, 201);
const path = "/" + shift.id;
const commands = path + "/commands";
const a = {
  action: "hold",
  team: "A",
  role: "A",
  people: 3,
  shelterId: "motia",
  requestId: randomUUID(),
};
const b = { ...a, team: "B", role: "B", requestId: randomUUID() };

// Discard the first response, as if the connection dropped after the write.
await request(commands, a);
const retry = await request(commands, a);
assert.equal(retry.replay, true);
assert.equal(retry.shift.version, 1);
assert.equal(retry.shift.holds.length, 1);
assert.equal((await request(commands, b, 409)).error, "insufficient");
const alternative = await request(commands, { ...b, shelterId: "yamuna", requestId: randomUUID() });
await request(commands, {
  action: "arrive",
  role: "desk",
  holdId: retry.holdId,
  requestId: randomUUID(),
});
await request(commands, {
  action: "release",
  team: "B",
  role: "B",
  holdId: alternative.holdId,
  requestId: randomUUID(),
});
const { shift: final } = await request(path);
assert.equal(final.version, 4);
assert.equal(final.holds.find((h) => h.id === retry.holdId)?.status, "arrived");
assert.equal(final.holds.find((h) => h.id === alternative.holdId)?.status, "released");
console.log("Handoff passed: retry, conflict, alternative, arrival, release and reload.");

const report = {
  action: "report",
  role: "desk",
  shelterId: "fatehpuri",
  places: 5,
  expectedVersion: final.version,
  requestId: randomUUID(),
};
const outdated = await request(
  commands,
  { ...report, expectedVersion: 0, requestId: randomUUID() },
  409,
);
assert.equal(outdated.error, "outdated_report");
const confirmed = await request(commands, report);
const duplicate = await request(commands, report);
assert.equal(duplicate.replay, true);
assert.deepEqual(duplicate.shift, confirmed.shift);
const group = await request(commands, {
  ...b,
  shelterId: "fatehpuri",
  people: 5,
  requestId: randomUUID(),
});
const reloaded = await request(path);
assert.deepEqual(reloaded.shift, group.shift);
assert.deepEqual(
  reloaded.shift.activity.map((event) => event.action),
  ["hold", "hold", "arrive", "release", "report", "hold"],
);
assert.deepEqual(
  reloaded.shift.activity.map((event) => event.version),
  [1, 2, 3, 4, 5, 6],
);
assert.equal(reloaded.shift.activity[4].places, 5);
assert.equal(reloaded.shift.activity[5].people, 5);
assert.ok(!JSON.stringify(reloaded.shift).includes(report.requestId));
assert.ok(reloaded.shift.activity.every((event) => Number.isSafeInteger(event.recordedAt)));
console.log(
  "Desk passed: outdated count rejected, report replayed once, group of five held, six unique events.",
);

const rush = "/" + (await request("", {}, 201)).shift.id;
const route = rush + "/commands";
const batch = {
  action: "dispatch",
  role: "desk",
  expectedVersion: 1,
  requestId: randomUUID(),
  sizes: [4, 3, 2, 3],
  destinations: ["yamuna", "fatehpuri", "fatehpuri", "motia"],
};
await request(route, {
  ...report,
  places: 5,
  shelterId: "fatehpuri",
  expectedVersion: 0,
  requestId: randomUUID(),
});
const stale = await request(route, { ...batch, expectedVersion: 0, requestId: randomUUID() }, 409);
assert.equal(stale.error, "outdated_plan");
assert.equal(stale.shift.holds.length, 0);
const held = await request(route, batch);
assert.equal(held.shift.holds.length, 4);
assert.equal((await request(route, batch)).replay, true);
async function readRecord() {
  const response = await send(rush + "/dispatch/2");
  assert.equal(response.status, 200);
  return response.json();
}
const issued = await readRecord();
assert.deepEqual(
  issued.reservations.map((r) => r.id),
  held.shift.holds.map((h) => h.id),
);
assert.ok(!JSON.stringify(issued).includes(batch.requestId));
await request(route, {
  action: "arrive",
  role: "desk",
  holdId: issued.reservations[0].id,
  requestId: randomUUID(),
});
await request(route, {
  action: "release",
  role: "desk",
  team: "Van 2",
  holdId: issued.reservations[1].id,
  requestId: randomUUID(),
});
assert.deepEqual(await readRecord(), issued);
assert.equal((await request(rush)).shift.version, 4);
console.log(
  "Winter rush passed. Stale plan refused, four holds saved once, record unchanged after arrival and release.",
);
