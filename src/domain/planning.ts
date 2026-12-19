import { availability } from "./shift.js";
import type { Shift } from "./shift.js";

type Site = ReturnType<typeof availability>[number];

function fitsAfter(first: Site | undefined, second: Site, a: number, b: number) {
  const alreadyTaken = first?.id === second.id ? a : 0;
  return second.free - alreadyTaken >= b;
}

// The desk compares hypothetical requests against one snapshot. Only a hold changes inventory.
export function compareGroups(shift: Shift, a: number, b: number, now: number) {
  if (![a, b].every((size) => Number.isSafeInteger(size) && size >= 1 && size <= 12)) {
    throw new RangeError("Each group must have 1 to 12 people");
  }
  const sites = availability(shift, 1, now).filter((site) => !site.reason);
  const first = sites.find((site) => site.free >= a);
  const second = sites.find((site) => fitsAfter(first, site, a, b));

  // At most nine pairs for this shift. Keep the first minimum in stable travel-time order.
  let joint: { first: Site; second: Site; minutes: number } | undefined;
  for (const left of sites) {
    if (left.free < a) continue;
    for (const right of sites) {
      if (!fitsAfter(left, right, a, b)) continue;
      const minutes = left.travelMinutes + right.travelMinutes;
      if (!joint || minutes < joint.minutes) joint = { first: left, second: right, minutes };
    }
  }
  return { first, second, joint };
}
