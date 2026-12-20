import { assignGroups, planRush } from "./rush.js";
import { startShift, type Shift } from "./shift.js";

type Rush = ReturnType<typeof planRush>;

function diagnose(sizes: number[], { plan, total, sites }: Rush) {
  if (plan.people === total) return;

  const waiting = sizes.flatMap((people, i) =>
    plan.destinations[i] === null ? [{ van: i + 1, people }] : [],
  );
  const fresh = sites.filter((s) => s.reason !== "verify");
  const available = fresh.reduce((sum, s) => sum + s.free, 0);
  const shortage = Math.max(0, total - available);

  const remaining = sites.map((site) => {
    const assigned = sizes.reduce(
      (sum, n, i) => sum + (plan.destinations[i] === site.id ? n : 0),
      0,
    );
    return {
      id: site.id,
      name: site.name,
      free: site.reason === "verify" ? null : site.free,
      assigned,
    };
  });

  // For each candidate, fit as many people as possible at the other sites.
  // Every skipped group must go to the candidate, and they can all go there
  // together. This gives the exact minimum even when vans need rerouting.
  const options = sites.map((site) => {
    const others = fresh.filter((s) => s.id !== site.id);
    const needed = total - assignGroups(sizes, others).people;
    const extra = needed - (site.reason === "verify" ? 0 : site.free);
    const usable = needed + site.held + site.arrived;
    return { site, extra, usable };
  });
  options.sort(
    (a, b) =>
      a.extra - b.extra ||
      a.site.travelMinutes - b.site.travelMinutes ||
      a.site.id.localeCompare(b.site.id),
  );

  return {
    waiting,
    remaining,
    shortage,
    available,
    minimum: options[0],
    recheck: options.find((option) => option.usable <= option.site.openingPlaces),
  };
}

// Recovery never changes the plan used for dispatch.
export function reviewRush(shift: Shift, sizes: number[], now: number) {
  const rush = planRush(shift, sizes, now);
  return { ...rush, recovery: diagnose(sizes, rush) };
}

export type Recovery = NonNullable<ReturnType<typeof diagnose>>;

// A read-only comparison using the usual four vans after all reports are verified.
// The first proposal sends Vans 2–4 out before considering the largest group.
export function splitBedExample() {
  const shift = startShift("example", 0);
  const verified = { ...shift, shelters: shift.shelters.map((s) => ({ ...s, reportedAt: 0 })) };
  const sizes = [4, 3, 2, 3];
  const { sites, plan } = planRush(verified, sizes, 0);
  const proposed = [null, "fatehpuri", "yamuna", "motia"];
  const remaining = sites.map((site) => {
    const used = proposed.reduce((sum, id, i) => sum + (id === site.id ? sizes[i]! : 0), 0);
    return { ...site, free: site.free - used };
  });
  const waiting = assignGroups([sizes[0]!], remaining);
  return { sizes, proposed, remaining, waiting, plan };
}
