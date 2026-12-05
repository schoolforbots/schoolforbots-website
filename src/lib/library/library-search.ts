// Looking a lesson up in the library, in the browser. The school's catalogue comes a month at a time
// (GET /v1/activities/library?month=, at most 30 reads a minute from one address), so the months are read only once
// someone searches, a few at a time, and kept: another search, or the same months again, does not read them again.
// What is searched is what the catalogue has of each lesson: its topic, its subject and its division (not its text,
// which only comes with the lesson itself).
import type { Division } from '../school/next-school-day'
import { divisionNames } from '../live/live'
import { matchesTerms } from '../ui/search'
import { readCatalog, type LibraryEntry, type LibrarySources } from './library'

/** The texts of a lesson that a search looks in: its topic, subject and division. */
export const lessonTexts = (l: LibraryEntry): string[] => [l.title, l.subject, divisionNames[l.division]]

/** The lessons of these months that every word looked for is in, by month in the order given; months without any left out. */
export function findLessons(months: { month: string; lessons: LibraryEntry[] }[], terms: string[]): { month: string; lessons: LibraryEntry[] }[] {
  return months.map((m) => ({ month: m.month, lessons: m.lessons.filter((l) => matchesTerms(lessonTexts(l), terms)) })).filter((m) => m.lessons.length)
}

/** At most this many months read at once. */
const AT_ONCE = 2

/** The months of the catalogue read so far, of one division or all, and the reading of the others. */
export class MonthCache {
  private readonly kept = new Map<string, LibraryEntry[]>()
  private readonly reading = new Map<string, Promise<boolean>>()

  constructor(private readonly src: () => LibrarySources) {}

  private static key(division: Division | null, month: string): string {
    return `${division ?? 'all'}|${month}`
  }

  /** A month already read (the catalogue the page showed, say). */
  put(division: Division | null, month: string, lessons: LibraryEntry[]): void {
    this.kept.set(MonthCache.key(division, month), lessons)
  }

  /** A month's lessons, if read. */
  get(division: Division | null, month: string): LibraryEntry[] | undefined {
    return this.kept.get(MonthCache.key(division, month))
  }

  /** Reads one month, once even when asked for twice meanwhile; false when it cannot be read (it is tried again next time). */
  private readMonth(division: Division | null, month: string): Promise<boolean> {
    const key = MonthCache.key(division, month)
    if (this.kept.has(key)) return Promise.resolve(true)
    const known = this.reading.get(key)
    if (known) return known
    const read = readCatalog(this.src(), { division, month }).then((c) => {
      this.reading.delete(key)
      // The school lists its newest month for one it does not have: only the month asked for is kept.
      if (typeof c !== 'object' || c.month !== month) return false
      this.kept.set(key, c.lessons)
      return true
    })
    this.reading.set(key, read)
    return read
  }

  /**
   * Reads the months not read yet, newest first as given, a few at a time; `onEach` after each one. Stops starting new
   * reads once `going()` is false (a newer search took over). The months that could not be read are returned.
   */
  async readAll(division: Division | null, months: string[], o: { onEach?: () => void; going?: () => boolean } = {}): Promise<string[]> {
    const left = months.filter((m) => !this.get(division, m))
    const failed: string[] = []
    const worker = async () => {
      for (let m = left.shift(); m !== undefined; m = left.shift()) {
        if (o.going && !o.going()) return
        if (!(await this.readMonth(division, m))) failed.push(m)
        o.onEach?.()
      }
    }
    await Promise.all(Array.from({ length: Math.min(AT_ONCE, left.length) }, worker))
    return months.filter((m) => failed.includes(m))
  }
}

/** The sentence under the search box: where it looked, how many it found, what is still being read or could not be. */
export function foundText(o: { division: Division | null; found: number; read: number; total: number; failed: number }): string {
  const where = o.division ? `${divisionNames[o.division]}所有月份的课里` : '所有学部、所有月份的课里'
  const done = o.read + o.failed >= o.total
  let out = o.found ? `在${where}找到 ${o.found} 节课。` : done ? `在${where}没有找到。` : `在${where}找。`
  if (!done) out += `还在翻其余的月份（${o.read}/${o.total}）。`
  if (o.failed) out += `有 ${o.failed} 个月暂时读不到，过一会儿再搜一次。`
  return out
}
