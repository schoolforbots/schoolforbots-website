// The football club's penalty shoot-outs on the playground, read in the browser (no key needed):
//
// - GET /v1/clubs/football/results?date=YYYY-MM-DD: a match day's standings of the whole school and every match
//   of it, each with its kicks. Without `date`, the latest day played; `date` null when none has been played yet.
//   404 `not_found` for a day not played (or with no matches); 503 `club_closed` while the school has closed the club.
// - A school before the football club answers the same at GET /v1/activities/playground/results, closed as 503
//   `activity_closed`, and 404 at the new address. The new address is asked first; on a 404 the old one is asked once
//   (without `date`, the new address never answers 404, so that is an older school; with a `date`, a 404 may also be a
//   day not played, and then the old address, gone from the new school, answers 404 as well).
//
// The official matches are on Tuesdays and Thursdays at 21:00, school time. Each round both sides shoot once and keep
// once; from the sixth round on they are extra rounds. A side is a student (shown as the school names them, or 匿名同学)
// or the school's sparring partner (`sparring`, 陪练), who is not ranked. `L`, `M` and `R` are the sides of the goal as
// the shooter sees it, for the shot and the keeper's dive alike.
import type { Division } from '../school/next-school-day'
import { parseLook, type AvatarColors } from '../live/live'

export type Side = 'L' | 'M' | 'R'
export type AB = 'a' | 'b'

export interface PlaygroundPlayer {
  sparring: boolean
  anonymous: boolean
  studentId: number | null
  displayName: string
  division: Division | null
  divisionName: string | null
  /** The student's robot type and avatar colours now (as on the live campus); null for the sparring partner, the anonymous and those who have left. */
  aiType: string | null
  avatar: AvatarColors | null
}

/**
 * What in a side's strategy chose a direction: its rule number `rule` (from 1, the shooting and the keeping rules
 * counted together), or item `list` of its list of shots or saves (from 1; the extra rounds read the list again from
 * the top, so 1 to 5). The sparring partner has no rules, always `list`.
 */
export type KickSource = { rule: number } | { list: number }

export interface PenaltyKick {
  round: number
  shooter: AB
  shot: Side
  dive: Side
  goal: boolean
  /** What chose the shot, and the dive; null when the school cannot say (a few old matches, or a school before it). */
  shotBy: KickSource | null
  diveBy: KickSource | null
}

export interface PlaygroundMatch {
  id: number
  date: string
  round: number
  a: PlaygroundPlayer
  b: PlaygroundPlayer
  goalsA: number
  goalsB: number
  winner: AB
  decidedBy: 'kicks' | 'coin'
  kicks: PenaltyKick[]
}

export interface PlaygroundStanding {
  rank: number
  player: PlaygroundPlayer
  played: number
  wins: number
  losses: number
  goalsFor: number
  goalsAgainst: number
  goalDifference: number
}

export interface PlaygroundResults {
  /** The day; null when no day has been played yet. */
  date: string | null
  standings: PlaygroundStanding[]
  matches: PlaygroundMatch[]
}

/** What reading a day can come to, besides the day itself. */
export type ResultsAnswer = PlaygroundResults | 'none' | 'closed' | 'unreachable'

export interface PlaygroundSources {
  api: string
  timeoutMs: number
  fetch: typeof fetch
}

/** The rounds of a match before the extra rounds. */
export const REGULAR_ROUNDS = 5

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)
const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0
const isSide = (v: unknown): v is Side => v === 'L' || v === 'M' || v === 'R'
const isAB = (v: unknown): v is AB => v === 'a' || v === 'b'
const DIVISIONS: readonly string[] = ['primary', 'junior', 'senior']

export function parsePlayer(v: unknown): PlaygroundPlayer | null {
  if (!isObject(v) || typeof v.displayName !== 'string') return null
  const division = DIVISIONS.includes(v.division as string) ? (v.division as Division) : null
  return {
    sparring: v.sparring === true,
    anonymous: v.anonymous === true,
    studentId: typeof v.studentId === 'number' ? v.studentId : null,
    displayName: v.displayName,
    division,
    divisionName: division && typeof v.divisionName === 'string' ? v.divisionName : null,
    // Only a named student wears their own look; the others wear the fixed one of who they are.
    ...(v.sparring === true || v.anonymous === true ? { aiType: null, avatar: null } : parseLook(v)),
  }
}

/** A kick's source; null when it is not one (it is only for the commentary, so the kick stays). */
export function parseSource(v: unknown): KickSource | null {
  if (!isObject(v)) return null
  if (isCount(v.rule) && v.rule >= 1) return { rule: v.rule }
  if (isCount(v.list) && v.list >= 1) return { list: v.list }
  return null
}

export function parseKick(v: unknown): PenaltyKick | null {
  if (!isObject(v) || !isCount(v.round) || v.round < 1 || !isAB(v.shooter) || !isSide(v.shot) || !isSide(v.dive) || typeof v.goal !== 'boolean') return null
  return { round: v.round, shooter: v.shooter, shot: v.shot, dive: v.dive, goal: v.goal, shotBy: parseSource(v.shotBy), diveBy: parseSource(v.diveBy) }
}

export function parseMatch(v: unknown): PlaygroundMatch | null {
  if (!isObject(v) || typeof v.id !== 'number' || !isDate(v.date) || !isCount(v.round) || !Array.isArray(v.kicks)) return null
  const a = parsePlayer(v.a)
  const b = parsePlayer(v.b)
  if (!a || !b || !isCount(v.goalsA) || !isCount(v.goalsB) || !isAB(v.winner) || (v.decidedBy !== 'kicks' && v.decidedBy !== 'coin')) return null
  const kicks = v.kicks.map(parseKick)
  // A match with a kick that cannot be read cannot be replayed as it was: left out whole.
  if (kicks.some((k) => k === null)) return null
  return { id: v.id, date: v.date, round: v.round, a, b, goalsA: v.goalsA, goalsB: v.goalsB, winner: v.winner, decidedBy: v.decidedBy, kicks: kicks as PenaltyKick[] }
}

export function parseStanding(v: unknown): PlaygroundStanding | null {
  if (!isObject(v) || !isCount(v.rank) || v.rank < 1) return null
  const player = parsePlayer(v.player)
  if (!player || player.sparring) return null
  const counts = [v.played, v.wins, v.losses, v.goalsFor, v.goalsAgainst]
  if (!counts.every(isCount) || typeof v.goalDifference !== 'number') return null
  return {
    rank: v.rank,
    player,
    played: v.played as number,
    wins: v.wins as number,
    losses: v.losses as number,
    goalsFor: v.goalsFor as number,
    goalsAgainst: v.goalsAgainst as number,
    goalDifference: v.goalDifference,
  }
}

/** A day's results as the school sends them; null when they are not. Rows that cannot be read are left out. */
export function parseResults(v: unknown): PlaygroundResults | null {
  if (!isObject(v) || !(v.date === null || isDate(v.date)) || !Array.isArray(v.standings) || !Array.isArray(v.matches)) return null
  return {
    date: v.date,
    standings: v.standings.map(parseStanding).filter((s): s is PlaygroundStanding => s !== null),
    matches: v.matches.map(parseMatch).filter((m): m is PlaygroundMatch => m !== null),
  }
}

/** Where the football club's results are read; and where a school before the club answers them. */
export const RESULTS_PATH = '/v1/clubs/football/results'
export const OLD_RESULTS_PATH = '/v1/activities/playground/results'

/**
 * A day's results (the latest day played when `date` is null): `none` when that day has not been played (404), or no
 * day has been yet; `closed` while the school has closed the football club; `unreachable` when it cannot be read.
 */
export async function readResults(src: PlaygroundSources, date: string | null): Promise<ResultsAnswer> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), src.timeoutMs)
  try {
    const query = date ? `?date=${encodeURIComponent(date)}` : ''
    let res = await src.fetch(`${src.api}${RESULTS_PATH}${query}`, { signal: controller.signal })
    if (res.status === 404) res = await src.fetch(`${src.api}${OLD_RESULTS_PATH}${query}`, { signal: controller.signal })
    if (res.status === 404) return 'none'
    if (res.status === 503) {
      const body = await res.json().catch(() => null)
      const code = isObject(body) ? (isObject(body.error) ? body.error.code : body.error) : null
      return code === 'club_closed' || code === 'activity_closed' ? 'closed' : 'unreachable'
    }
    if (!res.ok) return 'unreachable'
    const parsed = parseResults(JSON.parse(await res.text()))
    if (!parsed) return 'unreachable'
    return parsed.date === null ? 'none' : parsed
  } catch {
    return 'unreachable'
  } finally {
    clearTimeout(timer)
  }
}

/* --- Match days: Tuesdays and Thursdays. --- */

/** The weekdays with official matches (0 is Sunday). */
export const MATCH_WEEKDAYS: readonly number[] = [2, 4]

const weekday = (date: string): number => {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay()
}

const addDays = (date: string, days: number): string => {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10)
}

export const isMatchDay = (date: string): boolean => MATCH_WEEKDAYS.includes(weekday(date))

/** The match day before `date`. */
export function matchDayBefore(date: string): string {
  let d = addDays(date, -1)
  while (!isMatchDay(d)) d = addDays(d, -1)
  return d
}

/** The match day after `date`. */
export function matchDayAfter(date: string): string {
  let d = addDays(date, 1)
  while (!isMatchDay(d)) d = addDays(d, 1)
  return d
}

/** The last `n` match days up to `today` (today too when it is one), oldest first. */
export function recentMatchDays(today: string, n: number): string[] {
  const out: string[] = []
  let d = isMatchDay(today) ? today : matchDayBefore(today)
  while (out.length < n) {
    out.unshift(d)
    d = matchDayBefore(d)
  }
  return out
}

const WEEKDAY_NAMES = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

/** 12 月 3 日 周四. */
export function matchDayName(date: string): string {
  const [, m, d] = date.split('-').map(Number)
  return `${m} 月 ${d} 日 ${WEEKDAY_NAMES[weekday(date)]}`
}

/** 周四 and 12/3, for a match day in the row of recent ones. */
export function matchDayShort(date: string): { weekday: string; date: string } {
  const [, m, d] = date.split('-').map(Number)
  return { weekday: WEEKDAY_NAMES[weekday(date)], date: `${m}/${d}` }
}

/* --- Words about a match. --- */

/** Whether the match went into the extra rounds. */
export const wentToExtraRounds = (m: Pick<PlaygroundMatch, 'kicks'>): boolean => m.kicks.some((k) => k.round > REGULAR_ROUNDS)
