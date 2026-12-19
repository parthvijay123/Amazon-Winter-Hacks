import assert from "node:assert/strict";
import { test } from "node:test";
import { availability, startShift } from "../src/domain/shift.js";
import type { Hold } from "../src/domain/shift.js";

const now = Date.UTC(2026, 11, 18, 17, 10);
const shift = startShift("night", now);

test("keep the group together and show why the closest report is blocked", () => {
  const options = (size: number) => availability(shift, size, now)
    .filter(site => !site.reason).map(site => site.id);
  assert.deepEqual(options(3), ["motia", "yamuna"]);
  assert.deepEqual(options(4), ["yamuna"]);
  assert.deepEqual(options(5), []);
  assert.equal(availability(shift, 3, now).find(s => s.id === "fatehpuri")?.reason, "verify");
});

test("a report stops qualifying exactly at 15 minutes", () => {
  const reason = (age: number) => availability(shift, 3, now + age - 120_000)
    .find(s => s.id === "motia")?.reason;
  assert.equal(reason(899_999), null);
  assert.equal(reason(900_000), "verify");
});

test("ties use a stable site ID, independent of seed order", () => {
  const shelters = shift.shelters.map(site => ({ ...site, travelMinutes: 5 })).reverse();
  assert.equal(availability({ ...shift, shelters }, 3, now)[0]?.id, "motia");
});

test("invalid sizes fail, oversized groups get no match", () => {
  for (const size of [0, -1, 1.5, NaN, Infinity, 2 ** 53]) {
    assert.throws(() => availability(shift, size, now), RangeError);
  }
  assert.ok(availability(shift, 99, now).every(site => site.reason));
});

test("arrival converts a hold without spending capacity twice", () => {
  const totals = (status: Hold["status"], time: number) => {
    const hold = { id: "h1", shelterId: "motia", team: "A", people: 3, expiresAt: now + 1, status };
    const site = availability({ ...shift, holds: [hold] }, 3, time).find(s => s.id === "motia");
    assert.ok(site);
    return [site.free, site.held, site.arrived];
  };
  assert.deepEqual(totals("held", now), [0, 3, 0]);
  assert.deepEqual(totals("held", now + 1), [3, 0, 0]);
  assert.deepEqual(totals("arrived", now + 1), [0, 0, 3]);
  assert.deepEqual(totals("released", now), [3, 0, 0]);
});
