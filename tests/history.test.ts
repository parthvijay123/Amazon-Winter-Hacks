import { test } from "node:test";
import assert from "node:assert/strict";
import { summarizeNight } from "../src/domain/history.js";
import { nights } from "../src/domain/nights.js";

test("nightly aggregates agree with the DUSIB summary captured on 19 December", () => {
  const results = nights.map((n) => summarizeNight(n.groups, 3));
  assert.deepEqual(
    results.map((r) => r.reported),
    [195, 252, 254, 274, 280, 284, 236],
  );
  assert.deepEqual(
    results.map((r) => r.occupancy),
    [4705, 6121, 6423, 6666, 6888, 6856, 4955],
  );
  assert.ok(results.every((r) => r.listed === 383));
});

test("every record falls into exactly one category, including unknown and conflicting counts", () => {
  for (const night of nights) {
    let previous = Infinity;
    for (let size = 1; size <= 12; size++) {
      const r = summarizeNight(night.groups, size);
      assert.equal(r.missing + r.flagged + r.tooSmall + r.fit, r.listed);
      assert.ok(r.fit <= previous && r.tooSmall >= 0 && r.missing >= 0);
      previous = r.fit;
    }
  }
  const groups = nights.at(-1)!.groups;
  assert.deepEqual(summarizeNight(groups, 3), {
    listed: 383,
    reported: 236,
    occupancy: 4955,
    flagged: 12,
    fit: 208,
    missing: 147,
    tooSmall: 16,
  });
  assert.equal(summarizeNight(groups, 12).fit, 167);
  assert.throws(() => summarizeNight(groups, 13), RangeError);
  assert.throws(() => summarizeNight(groups, 0), RangeError);
});
