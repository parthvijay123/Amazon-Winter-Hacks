import { availability, statusAt, type Shift } from "./shift.js";

export function validQueue(sizes: unknown): sizes is number[] {
  return (
    Array.isArray(sizes) &&
    sizes.length >= 2 &&
    sizes.length <= 6 &&
    sizes.every((n) => Number.isSafeInteger(n) && n >= 1 && n <= 12)
  );
}

export function hasActiveVans(shift: Shift, now: number) {
  return shift.holds.some(
    (h) => h.team.startsWith("Van ") && ["held", "arrived"].includes(statusAt(h, now)),
  );
}

type Site = ReturnType<typeof availability>[number];
interface Plan {
  people: number;
  groups: number;
  minutes: number;
  destinations: (string | null)[];
}

function better(a: Plan, b: Plan) {
  return a.people - b.people || a.groups - b.groups || b.minutes - a.minutes;
}

// Each suffix depends only on the seats remaining, regardless of how we got here.
export function assignGroups(sizes: number[], sites: Site[]) {
  const memo = new Map<string, Plan>();
  function visit(index: number, free: number[]): Plan {
    const size = sizes[index];
    if (size === undefined) return { people: 0, groups: 0, minutes: 0, destinations: [] };
    const key = [index, ...free].join(",");
    const cached = memo.get(key);
    if (cached) return cached;

    let best: Plan | undefined;
    for (const [i, site] of sites.entries()) {
      const remaining = free[i]! - size;
      if (remaining < 0) continue;
      const next = free.slice();
      next[i] = remaining;
      const tail = visit(index + 1, next);
      const candidate = {
        people: size + tail.people,
        groups: 1 + tail.groups,
        minutes: site.travelMinutes + tail.minutes,
        destinations: [site.id, ...tail.destinations],
      };
      if (!best || better(candidate, best) > 0) best = candidate;
    }
    // Skipping is allowed in the estimate only. Dispatch requires a complete plan.
    const skip = visit(index + 1, free);
    if (!best || better(skip, best) > 0) best = { ...skip, destinations: [null, ...skip.destinations] };
    memo.set(key, best);
    return best;
  }
  return visit(
    0,
    sites.map((s) => s.free),
  );
}

function nearest(sizes: number[], sites: Site[]) {
  const free = sites.map((s) => s.free);
  let placed = 0;
  const destinations = sizes.map((size) => {
    const index = free.findIndex((n) => n >= size);
    if (index < 0) return null;
    free[index] = free[index]! - size;
    placed += size;
    return sites[index]!.id;
  });
  return { placed, destinations };
}

export function planRush(shift: Shift, sizes: number[], now: number) {
  if (!validQueue(sizes)) throw new RangeError("Expected 2–6 groups of 1–12 people");
  const sites = availability(shift, 1, now);
  const fresh = sites.filter((s) => !s.reason);
  const plan = assignGroups(sizes, fresh);
  const total = sizes.reduce((sum, n) => sum + n, 0);
  let call: { site: Site; gain: number } | undefined;
  for (const site of sites) {
    if (site.reason !== "verify" || site.free <= 0 || plan.people === total) continue;
    const gain = assignGroups(sizes, [...fresh, site]).people - plan.people;
    if (gain > (call?.gain ?? 0)) call = { site, gain };
  }
  const inOrder = nearest(sizes, fresh);
  return {
    plan,
    sites,
    total,
    call,
    inOrder: inOrder.placed,
    nearestDestinations: inOrder.destinations,
    largestFirst: nearest(
      [...sizes].sort((a, b) => b - a),
      fresh,
    ).placed,
  };
}

// A shelter can take several vans, but a van cannot be split between shelters.
export function groupByShelter(sizes: number[], destinations: Plan["destinations"]) {
  const groups = new Map<string | null, { van: number; people: number }[]>();
  destinations.forEach((id, index) => {
    const assigned = groups.get(id) ?? [];
    assigned.push({ van: index + 1, people: sizes[index]! });
    groups.set(id, assigned);
  });
  return groups;
}
