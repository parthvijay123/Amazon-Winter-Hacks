import assert from "node:assert/strict";
import { test } from "node:test";
import { randomUUID } from "node:crypto";
import { handler, parseCommand } from "../src/api/handler.js";

const hold = {
  role: "A",
  action: "hold",
  team: "A",
  requestId: randomUUID(),
  people: 3,
  shelterId: "motia",
};

test("commands accept only a bounded group and a matching demo role", () => {
  for (const people of [null, 1.5, -1, 0, "3", 13]) {
    assert.equal(parseCommand(JSON.stringify({ ...hold, people })), undefined);
  }
  assert.equal(parseCommand(JSON.stringify({ ...hold, role: "B" })), undefined);
  assert.equal(parseCommand(JSON.stringify({ ...hold, role: "desk" })), undefined);
  const arrive = { action: "arrive", holdId: "motia-1", requestId: randomUUID() };
  assert.equal(parseCommand(JSON.stringify({ ...arrive, role: "A" })), undefined);
  assert.deepEqual(parseCommand(JSON.stringify({ ...arrive, role: "desk" })), arrive);
});

test("clients cannot override the server's clock or number of free beds", () => {
  const command = parseCommand(JSON.stringify({ ...hold, now: 0, free: 999 }));
  assert.ok(command);
  assert.equal("now" in command, false);
  assert.equal("free" in command, false);
});

test("the API rejects malformed requests before touching the database", async () => {
  const rawPath = "/api/shifts/" + randomUUID() + "/commands";
  for (const body of ["", "{", "null", "{}", "x".repeat(2049)]) {
    const result = await handler({ rawPath, requestContext: { http: { method: "POST" } }, body });
    assert.equal(result.statusCode, 400);
  }
});

test("only the desk may send a complete capacity report", () => {
  const report = {
    action: "report",
    requestId: randomUUID(),
    shelterId: "fatehpuri",
    places: 0,
    expectedVersion: 0,
  };
  const input = { ...report, role: "desk" };
  assert.deepEqual(parseCommand(JSON.stringify(input)), report);
  for (const change of [
    { role: "A" },
    { role: "B" },
    { expectedVersion: -1 },
    { expectedVersion: undefined },
    { places: 1.5 },
    { places: "2" },
    { places: -1 },
    { shelterId: "" },
  ]) {
    assert.equal(parseCommand(JSON.stringify({ ...input, ...change })), undefined);
  }
});

test("dispatch requires desk approval and a bounded destination list", () => {
  const cmd = {
    action: "dispatch",
    role: "desk",
    requestId: randomUUID(),
    sizes: [2, 3],
    destinations: ["yamuna", "motia"],
    expectedVersion: 0,
  };
  assert.ok(parseCommand(JSON.stringify(cmd)));
  for (const change of [
    { role: "A" },
    { expectedVersion: 1.1 },
    { sizes: [1, 13] },
    { sizes: [1.5, 3] },
    { destinations: ["motia"] },
    { destinations: [null, "motia"] },
    { sizes: Array(7).fill(1), destinations: Array(7).fill("motia") },
  ]) {
    assert.equal(parseCommand(JSON.stringify({ ...cmd, ...change })), undefined);
  }
});
