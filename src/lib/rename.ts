// Set this once to the coordinated launch date (YYYY-MM-DD, school time).
// Keeping the date in source prevents subsequent builds from restarting the month.
export const renameDay: string | null = '2026-12-21'

export function showRename(day: string | null, now: number, preview: boolean): boolean {
  if (!day) return preview
  const start = Date.parse(day + 'T00:00:00+08:00')
  if (!Number.isFinite(start)) return false
  const [year, month, date] = day.split('-').map(Number)
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
  const end = Date.UTC(year, month, Math.min(date, last), -8)
  return now >= start && now < end
}
