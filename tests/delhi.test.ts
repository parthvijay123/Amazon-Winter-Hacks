import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ShiftMap } from "../src/web/ShiftMap.js";
import { availability, startShift } from "../src/domain/shift.js";
import { origin, stops } from "../src/web/delhi.js";

test("every simulated shelter links to the intended DUSIB location", () => {
  const sites = startShift("delhi", 0).shelters;
  assert.deepEqual(sites.map((s) => s.id).sort(), Object.keys(stops).sort());
  assert.deepEqual(
    Object.values(stops)
      .map((s) => s.code)
      .sort((a, b) => a - b),
    [11, 28, 98],
  );
  // Independently project the published latitude and longitude to catch swapped axes or pins.
  const check = (id: keyof typeof stops, code: number, lat: number, lon: number) => {
    const [x, y] = stops[id].point;
    assert.equal(stops[id].code, code);
    assert.ok(Math.abs(77.2265 + (x - 3500) / 97600 - lon) < 0.00001);
    assert.ok(Math.abs(28.6579 - (y - 2200) / 111195 - lat) < 0.00001);
  };
  check("motia", 28, 28.65183907, 77.2080388);
  check("fatehpuri", 11, 28.66077, 77.22433);
  check("yamuna", 98, 28.6614, 77.24495);
});

test("each road trace starts at Naya Bazaar and ends near its own shelter", () => {
  for (const stop of Object.values(stops)) {
    const vertices = stop.route
      .slice(1)
      .split(" ")
      .map((pair) => {
        const [x, y] = pair.split(",").map(Number);
        assert.ok(x !== undefined && y !== undefined && x >= 0 && x <= 7000 && y >= 0 && y <= 4400);
        return [x, y] as const;
      });
    assert.deepEqual(vertices[0], origin);
    const [endX, endY] = vertices.at(-1)!;
    assert.ok(Math.hypot(endX - stop.point[0], endY - stop.point[1]) <= 75);
    const length = vertices.slice(1).reduce((sum, [x, y], i) => {
      const [prevX, prevY] = vertices[i]!;
      return sum + Math.hypot(x - prevX, y - prevY);
    }, 0);
    // Simplifying the display line removes a few metres of bends.
    assert.ok(Math.abs(length - stop.metres) < stop.metres * 0.03);
  }
});

test("the map follows the eligible site or held destination and never mislabels a legacy shift", () => {
  const shift = startShift("delhi", 0);
  const sites = availability(shift, 3, 0);
  const draw = (destination?: string) =>
    renderToStaticMarkup(createElement(ShiftMap, { sites, destination }));
  assert.match(draw(), /nsid=28"/);
  assert.match(draw("yamuna"), /nsid=98"/);
  assert.match(draw("fatehpuri"), /nsid=11"/);
  const noMatch = renderToStaticMarkup(createElement(ShiftMap, { sites: availability(shift, 5, 0) }));
  assert.doesNotMatch(noMatch, /nsid=/);
  const earlier = sites.map((site) => ({ ...site, id: "previous-" + site.id }));
  const legacy = renderToStaticMarkup(createElement(ShiftMap, { sites: earlier }));
  assert.match(legacy, /New shift/);
  assert.doesNotMatch(legacy, /nsid=/);
});
