import type { DigestCadence } from '@/db/schema'

const DAY_MS = 24 * 60 * 60 * 1000
const WEEK_MS = 7 * DAY_MS

/**
 * Midnight UTC of the Monday on/before `date`. ISO weeks start Monday (`getUTCDay() === 1`);
 * `digests.weekOf` is always this value, so two calls for any day in the same week agree.
 */
export function startOfIsoWeekUtc(date: Date): Date {
  const utcMidnight = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()))
  const isoWeekday = utcMidnight.getUTCDay() === 0 ? 7 : utcMidnight.getUTCDay() // Mon=1..Sun=7
  utcMidnight.setUTCDate(utcMidnight.getUTCDate() - (isoWeekday - 1))
  return utcMidnight
}

/** Midnight UTC of the day containing `date` — the daily cadence's period start. */
export function startOfUtcDay(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()))
}

/** `YYYY-MM-DD`, matching the `date` column `digests.weekOf` is stored/compared as. */
export function formatDateOnly(date: Date): string {
  return date.toISOString().slice(0, 10)
}

/**
 * The `[start, end)` window that a digest for the period starting at `periodStart`
 * covers. `periodStart` (a Monday for the weekly cadence, midnight UTC for the daily
 * one) is the window's exclusive end, so a summary created at the exact moment a digest
 * runs is never double-counted between this period and the next.
 */
export function digestWindowFor(
  periodStart: Date,
  cadence: DigestCadence = 'weekly',
): { start: Date; end: Date } {
  return { start: new Date(periodStart.getTime() - (cadence === 'daily' ? DAY_MS : WEEK_MS)), end: periodStart }
}

/**
 * Whether a digest of `cadence` is due on `date`.
 *
 * The digest job is scheduled daily (it has to be, for the daily cadence), so the
 * weekly cadence's "only Mondays" is enforced here rather than in the cron expression.
 */
export function isDigestDue(date: Date, cadence: DigestCadence): boolean {
  return cadence === 'daily' || startOfUtcDay(date).getUTCDay() === 1
}
