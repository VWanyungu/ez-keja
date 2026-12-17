/** Kenya has no daylight saving, so a fixed +3 h is exact (same assumption as template-kit's formatEat). */
const EAT_MS = 3 * 3_600_000;

/** The Monday (YYYY-MM-DD) of the Africa/Nairobi week that contains `at`. Matches `building_visits.visit_week`. */
export function nairobiWeekStart(at: Date): string {
  const local = new Date(at.getTime() + EAT_MS); // read with getUTC*: these are Nairobi wall-clock fields
  const isoDow = local.getUTCDay() === 0 ? 7 : local.getUTCDay();
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() - (isoDow - 1))).toISOString().slice(0, 10);
}

/** Today's date (YYYY-MM-DD) in Nairobi. */
export const nairobiDate = (at: Date): string => new Date(at.getTime() + EAT_MS).toISOString().slice(0, 10);
