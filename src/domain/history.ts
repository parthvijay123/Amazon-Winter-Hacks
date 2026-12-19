import type { nights } from "./nights.js";

type Category = (typeof nights)[number]["groups"][number];

export function summarizeNight(groups: Category[], size: number) {
  if (!Number.isInteger(size) || size < 1 || size > 12) {
    throw new RangeError("Historical group sizes run from 1 to 12");
  }
  let listed = 0,
    reported = 0,
    occupancy = 0,
    flagged = 0,
    fit = 0;
  for (const group of groups) {
    listed += group.listed;
    flagged += group.flagged;
    occupancy += group.occupancy;
    reported += group.flagged;
    // Bucket 12 includes every larger margin. Missing reports are outside the histogram.
    group.margins.forEach((count, margin) => {
      reported += count;
      if (margin >= size) fit += count;
    });
  }
  return {
    listed,
    reported,
    occupancy,
    flagged,
    fit,
    missing: listed - reported,
    tooSmall: reported - flagged - fit,
  };
}
