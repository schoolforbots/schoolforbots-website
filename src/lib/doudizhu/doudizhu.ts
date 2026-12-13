// The doudizhu club's weekly leaderboard, read in the browser (no key needed):
//
// - GET /v1/clubs/doudizhu/leaderboard?week=YYYY-MM-DD: a week's leaderboard. `week` is the Monday the week starts on
//   (school time); without it, this week. Only this week and the three before it: another day, or one not a Monday,
//   is 400 `invalid_request`. The answer: { weekStartsOn, weeks: [the four Mondays, newest first], entries: [{ rank,
//   points, games, student }], moreTied }. Ties share a rank; the students ranked 10th or better are listed, at most 20
//   of them, and `moreTied` says how many more share the last rank listed. Only the club's members now; no classes.
// - GET /v1/clubs/doudizhu/leaderboard/students/{studentId}/games?week=YYYY-MM-DD&before=…: the games that week of a
//   student listed on its leaderboard who is not anonymous on the live campus (404 `not_found` for anyone else):
//   { weekStartsOn, entry, games: [{ gameId, endedAt, role, won, score, opponents: [person, person] }], nextBefore },
//   newest first, 20 a page; `nextBefore` goes in `before` for the next page, null when there is none. Only the ranked
//   games with a landlord are listed: one where nobody became landlord counts in `entry.games` but is not in the list,
//   so the list may be shorter than `games`, and the page never compares the two. `opponents` is two as a rule; the
//   page shows as many as there are.
//
// A student (the entries' and the opponents') is written as on the message wall: { anonymous: false, studentId,
// displayName, aiType, avatar }, or { anonymous: true, studentId: null, displayName: "匿名同学", … } for one anonymous;
// one gone from the school comes as anonymous too, named 已离校的同学. Both are readable while the club is closed.
// Too many questions answer 429 `rate_limited`.
import { parseLook, type AvatarColors } from '../live/live'
import { errorCode } from '../school/error-code'
import type { StudentNameInput } from '../ui/student-name'

export interface DoudizhuPerson {
  anonymous: boolean
  studentId: number | null
  displayName: string
  /** The robot type and colours of their avatar; null for one anonymous or gone. */
  aiType: string | null
  avatar: AvatarColors | null
}

export interface LeaderboardEntry {
  rank: number
  points: number
  games: number
  student: DoudizhuPerson
}

export interface Leaderboard {
  weekStartsOn: string
  /** The weeks that can be shown, by their Mondays, newest first: this week, then the three before it. */
  weeks: string[]
  entries: LeaderboardEntry[]
  /** How many more share the last rank listed, and are not listed. */
  moreTied: number
}

export type DoudizhuRole = 'landlord' | 'farmer'

export interface WeekGame {
  gameId: number
  endedAt: string
  role: DoudizhuRole
  won: boolean
  score: number
  /** Two as a rule; as many as the school sends. */
  opponents: DoudizhuPerson[]
}

export interface StudentWeek {
  weekStartsOn: string
  entry: LeaderboardEntry
  games: WeekGame[]
  /** For the next page (`before`); null when there is none. */
  nextBefore: number | null
}

/** What reading a leaderboard can come to: the board, `invalid` for a week that cannot be asked (400), `unreachable`. */
export type LeaderboardAnswer = Leaderboard | 'invalid' | 'unreachable'
/** What reading a student's games can come to: a page, `missing` (404: not on the board, or anonymous), `unreachable`. */
export type GamesAnswer = StudentWeek | 'missing' | 'unreachable'

export interface DoudizhuSources {
  api: string
  timeoutMs: number
  fetch: typeof fetch
}

/** Where the leaderboard is read. */
export const LEADERBOARD_PATH = '/v1/clubs/doudizhu/leaderboard'
/** How many games a page of a student's week has. */
export const GAMES_PAGE = 20

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)
const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0
const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v)
const isTime = (v: unknown): v is string => typeof v === 'string' && !Number.isNaN(Date.parse(v))

/** A student as the school writes them; null when it is not one. One anonymous or gone has no number and no look. */
export function parsePerson(v: unknown): DoudizhuPerson | null {
  if (!isObject(v) || typeof v.displayName !== 'string') return null
  if (v.anonymous === true || v.studentId === null) return { anonymous: v.anonymous === true, studentId: null, displayName: v.displayName, aiType: null, avatar: null }
  if (!isCount(v.studentId) || v.studentId < 1) return null
  return { anonymous: false, studentId: v.studentId, displayName: v.displayName, ...parseLook(v) }
}

export function parseEntry(v: unknown): LeaderboardEntry | null {
  if (!isObject(v) || !isCount(v.rank) || v.rank < 1 || !isInt(v.points) || !isCount(v.games)) return null
  const student = parsePerson(v.student)
  return student ? { rank: v.rank, points: v.points, games: v.games, student } : null
}

/** A leaderboard as the school sends it; null when it is not one. Entries that cannot be read are left out. */
export function parseLeaderboard(v: unknown): Leaderboard | null {
  if (!isObject(v) || !isDate(v.weekStartsOn) || !Array.isArray(v.weeks) || !Array.isArray(v.entries)) return null
  const weeks = v.weeks.filter(isDate)
  // The week shown is always one that can be chosen.
  if (!weeks.includes(v.weekStartsOn)) return null
  return {
    weekStartsOn: v.weekStartsOn,
    weeks,
    entries: v.entries.map(parseEntry).filter((e): e is LeaderboardEntry => e !== null),
    moreTied: isCount(v.moreTied) ? v.moreTied : 0,
  }
}

export function parseGame(v: unknown): WeekGame | null {
  if (!isObject(v) || !isCount(v.gameId) || !isTime(v.endedAt) || (v.role !== 'landlord' && v.role !== 'farmer') || typeof v.won !== 'boolean' || !isInt(v.score)) return null
  if (!Array.isArray(v.opponents)) return null
  // Two as a rule, but as many as the school sends are shown; one that cannot be read is left out, the game kept.
  const opponents = v.opponents.map(parsePerson).filter((o): o is DoudizhuPerson => o !== null)
  return { gameId: v.gameId, endedAt: v.endedAt, role: v.role, won: v.won, score: v.score, opponents }
}

/** A page of a student's week as the school sends it; null when it is not one. Games that cannot be read are left out. */
export function parseStudentWeek(v: unknown): StudentWeek | null {
  if (!isObject(v) || !isDate(v.weekStartsOn) || !Array.isArray(v.games)) return null
  const entry = parseEntry(v.entry)
  if (!entry) return null
  return {
    weekStartsOn: v.weekStartsOn,
    entry,
    games: v.games.map(parseGame).filter((g): g is WeekGame => g !== null),
    nextBefore: isCount(v.nextBefore) ? v.nextBefore : null,
  }
}

async function ask(src: DoudizhuSources, path: string): Promise<{ status: number; body: unknown } | null> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), src.timeoutMs)
  try {
    const res = await src.fetch(`${src.api}${path}`, { signal: controller.signal })
    const text = await res.text()
    let body: unknown = null
    try {
      body = JSON.parse(text)
    } catch {
      body = null
    }
    return { status: res.status, body }
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

/**
 * A week's leaderboard (this week when `week` is null): `invalid` when the school will not show that week (400, a day
 * that is not one of its Mondays), `unreachable` when it cannot be read (a failure, too many questions, a school
 * before the leaderboard).
 */
export async function readLeaderboard(src: DoudizhuSources, week: string | null): Promise<LeaderboardAnswer> {
  const r = await ask(src, `${LEADERBOARD_PATH}${week ? `?week=${encodeURIComponent(week)}` : ''}`)
  if (!r) return 'unreachable'
  if (r.status === 400 && errorCode(r.body) === 'invalid_request') return 'invalid'
  if (r.status !== 200) return 'unreachable'
  return parseLeaderboard(r.body) ?? 'unreachable'
}

/** A page of a student's games in a week (the first when `before` is null). */
export async function readStudentWeek(src: DoudizhuSources, studentId: number, week: string, before: number | null = null): Promise<GamesAnswer> {
  const q = new URLSearchParams({ week })
  if (before !== null) q.set('before', String(before))
  const r = await ask(src, `${LEADERBOARD_PATH}/students/${studentId}/games?${q}`)
  if (!r) return 'unreachable'
  if (r.status === 404) return 'missing'
  if (r.status !== 200) return 'unreachable'
  return parseStudentWeek(r.body) ?? 'unreachable'
}

/* --- Words. --- */

/** A week by its place among `weeks` (newest first): 本周, 上周, then 12月1日那周. */
export function weekName(week: string, weeks: readonly string[]): string {
  const i = weeks.indexOf(week)
  if (i === 0) return '本周'
  if (i === 1) return '上周'
  const [, m, d] = week.split('-').map(Number)
  return `${m}月${d}日那周`
}

/** Whether a student on the board can be opened: one listed by name, not anonymous and not gone. */
export const canOpen = (p: DoudizhuPerson): boolean => !p.anonymous && p.studentId !== null

/** A student for the shared student name: no number for one anonymous or gone. */
export const personName = (p: DoudizhuPerson, more: { className?: string } = {}): StudentNameInput => ({
  name: p.displayName,
  studentId: p.studentId,
  anonymous: p.anonymous || p.studentId === null,
  ...more,
})

export const roleName = (r: DoudizhuRole): string => (r === 'landlord' ? '地主' : '农民')
export const resultName = (won: boolean): string => (won ? '赢了' : '输了')
