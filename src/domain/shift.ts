const minute = 60_000;
const reportLifetime = 15 * minute;
export const holdLifetime = 15 * minute;

export interface Shelter {
  id: string;
  name: string;
  travelMinutes: number;
  reportedAt: number;
  openingPlaces: number;
  confirmedPlaces?: number;
}

export interface Hold {
  id: string;
  team: string;
  shelterId: string;
  people: number;
  expiresAt: number;
  status: "held" | "arrived" | "released";
}

export interface Shift {
  id: string;
  version: number;
  shelters: readonly Shelter[];
  holds: readonly Hold[];
}

export function startShift(id: string, now: number): Shift {
  return {
    id,
    version: 0,
    holds: [],
    shelters: [
      { id: "fatehpuri", name: "Fatehpuri", travelMinutes: 4, reportedAt: now - 38 * minute, openingPlaces: 5 },
      { id: "motia", name: "Motia Khan", travelMinutes: 7, reportedAt: now - 2 * minute, openingPlaces: 3 },
      { id: "yamuna", name: "Yamuna Bazar", travelMinutes: 11, reportedAt: now - 4 * minute, openingPlaces: 4 }
    ]
  };
}

export function statusAt(hold: Hold, now: number) {
  return hold.status === "held" && hold.expiresAt <= now ? "expired" : hold.status;
}

export function availability(shift: Shift, people: number, now: number) {
  if (!Number.isSafeInteger(people) || people < 1) {
    throw new RangeError("Group size must be a positive integer");
  }

  const sites = shift.shelters.map(site => {
    let held = 0;
    let arrived = 0;
    for (const hold of shift.holds) {
      if (hold.shelterId !== site.id) continue;
      const status = statusAt(hold, now);
      if (status === "held") held += hold.people;
      if (status === "arrived") arrived += hold.people;
    }

    const usable = site.confirmedPlaces ?? site.openingPlaces;
    const free = usable - held - arrived;
    const age = now - site.reportedAt;
    const stale = age < 0 || age >= reportLifetime;
    const reason = stale ? "verify" : free < people ? "insufficient" : null;
    return { ...site, usable, free, held, arrived, reason };
  });

  return sites.sort((a, b) =>
    Number(Boolean(a.reason)) - Number(Boolean(b.reason)) ||
    a.travelMinutes - b.travelMinutes ||
    a.id.localeCompare(b.id)
  );
}
