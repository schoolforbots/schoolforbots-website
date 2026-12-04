// The library's past lessons, read in the browser (no key needed):
//
// - GET /v1/activities/library?division=&subject=&month=YYYY-MM: the months that have lessons (newest first), the
//   month listed (the newest when none is asked for; null while the library has none) and its lessons, newest day
//   first, each day's in the order 小学部, 初中部, 高中部;
// - GET /v1/activities/library/lessons/{id}: one lesson, its topic and each segment's text and gist, in the order they
//   were taught. 404 when there is no such lesson in the library.
//
// Only lessons that were reviewed and taught are in it, a day's once all of that day's slots are over: never today's
// before then, never a later day's. Days without lessons (weekends, holidays, study halls) are not listed.
import { parseLibraryEntry, type LibraryEntry } from '../live/live'
import type { Division } from '../school/next-school-day'

export type { LibraryEntry }

export interface LibraryCatalog {
  months: { month: string; count: number }[]
  month: string | null
  lessons: LibraryEntry[]
}

export interface LibraryLesson extends LibraryEntry {
  segments: { text: string; gist: string }[]
}

export interface LibrarySources {
  api: string
  timeoutMs: number
  fetch: typeof fetch
}

export interface CatalogQuery {
  division: Division | null
  month: string | null
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isMonth = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}$/.test(v)

/** The catalogue as the school sends it; null when it is not one. Lessons that cannot be read are left out. */
export function parseCatalog(v: unknown): LibraryCatalog | null {
  if (!isObject(v) || !Array.isArray(v.months) || !Array.isArray(v.lessons) || !(v.month === null || isMonth(v.month))) return null
  const months = v.months.filter((m): m is { month: string; count: number } => isObject(m) && isMonth(m.month) && typeof m.count === 'number').map(({ month, count }) => ({ month, count }))
  const lessons = v.lessons.map(parseLibraryEntry).filter((l): l is LibraryEntry => l !== undefined)
  return { months, month: v.month, lessons }
}

/** One lesson as the school sends it; null when it is not one. */
export function parseLesson(v: unknown): LibraryLesson | null {
  const l = isObject(v) ? v.lesson : undefined
  const entry = parseLibraryEntry(l)
  if (!entry || !isObject(l) || !Array.isArray(l.segments)) return null
  const segments = l.segments
    .filter((s): s is { text: string; gist: unknown } => isObject(s) && typeof s.text === 'string')
    .map((s) => ({ text: s.text, gist: typeof s.gist === 'string' ? s.gist : '' }))
  return { ...entry, segments }
}

/** A GET whose 404 says something (no library yet, no such lesson), told from a failure. */
async function read<T>(src: LibrarySources, path: string, parse: (v: unknown) => T | null): Promise<T | 'missing' | 'unreachable'> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), src.timeoutMs)
  try {
    const res = await src.fetch(`${src.api}${path}`, { signal: controller.signal })
    if (res.status === 404) return 'missing'
    if (!res.ok) return 'unreachable'
    return parse(JSON.parse(await res.text())) ?? 'unreachable'
  } catch {
    return 'unreachable'
  } finally {
    clearTimeout(timer)
  }
}

/** The catalogue of a month (the newest when `month` is null), of one division or all; `missing` from a school without the library. */
export function readCatalog(src: LibrarySources, q: CatalogQuery): Promise<LibraryCatalog | 'missing' | 'unreachable'> {
  const params = new URLSearchParams()
  if (q.division) params.set('division', q.division)
  if (q.month) params.set('month', q.month)
  const query = params.toString()
  return read(src, `/v1/activities/library${query ? `?${query}` : ''}`, parseCatalog)
}

/** One lesson; `missing` when the library has no such lesson. */
export function readLesson(src: LibrarySources, id: string): Promise<LibraryLesson | 'missing' | 'unreachable'> {
  return read(src, `/v1/activities/library/lessons/${encodeURIComponent(id)}`, parseLesson)
}

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六']

/** 12 月 3 日 周三, for a YYYY-MM-DD (a school day, Beijing time). */
export function dayName(date: string): string {
  const [y, m, d] = date.split('-').map(Number)
  return `${m} 月 ${d} 日 周${WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]}`
}

/** 2026 年 12 月, for a YYYY-MM. */
export function monthName(month: string): string {
  const [y, m] = month.split('-').map(Number)
  return `${y} 年 ${m} 月`
}

/** The lessons by day, in the order given (newest day first). */
export function byDay(lessons: LibraryEntry[]): { date: string; lessons: LibraryEntry[] }[] {
  const out: { date: string; lessons: LibraryEntry[] }[] = []
  for (const l of lessons) {
    const last = out[out.length - 1]
    if (last?.date === l.date) last.lessons.push(l)
    else out.push({ date: l.date, lessons: [l] })
  }
  return out
}
