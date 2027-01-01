// Set this once to the coordinated launch date (YYYY-MM-DD, school time).
// Keeping the date in source prevents subsequent builds from restarting the month.
export const renameDay: string | null = '2026-12-21'

/** Always, in milliseconds that JSON can carry. */
const EVER = Number.MAX_SAFE_INTEGER

/**
 * When the notice shows, in milliseconds: from the first until before the second, one calendar month from midnight of
 * `day` in school time. With no day set, always in a preview and never otherwise; never for a day that is not one.
 */
export function renameSpan(day: string | null, preview: boolean): [from: number, until: number] {
  if (!day) return [0, preview ? EVER : 0]
  const start = Date.parse(day + 'T00:00:00+08:00')
  if (!Number.isFinite(start)) return [0, 0]
  const [year, month, date] = day.split('-').map(Number)
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
  return [start, Date.UTC(year, month, Math.min(date, last), -8)]
}
