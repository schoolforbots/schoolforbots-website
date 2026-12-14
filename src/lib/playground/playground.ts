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
// once; from the sixth round on they are extra rounds, at most five of them, and a match still level after them is a draw
// (`winner` null, `decidedBy` 'draw'). A side is a student (shown as the school names them, or 匿名同学)
// or the school's sparring partner (`sparring`, 陪练), who is not ranked. `L`, `M` and `R` are the sides of the goal as
// the shooter sees it, for the shot and the keeper's dive alike.
import type { Division } from '../school/next-school-day'
import { parseLook, type AvatarColors } from '../live/live'
import { studentNameText, type StudentNameInput } from '../ui/student-name'
import { errorCode } from '../school/error-code'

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
  /** Who won; null for a draw. */
  winner: AB | null
  /** `kicks`: won by the kicks; `draw`: still level after the extra rounds. */
  decidedBy: 'kicks' | 'draw'
  kicks: PenaltyKick[]
}

export interface PlaygroundStanding {
  rank: number
  player: PlaygroundPlayer
  played: number
  wins: number
  draws: number
  losses: number
  /** 3 for a win, 1 for a draw, 0 for a loss. */
  points: number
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

/** A kick's source; null when it is not one (it only lights the parent's strategy, so the kick stays). */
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
  if (!a || !b || !isCount(v.goalsA) || !isCount(v.goalsB)) return null
  // A draw has no winner; a match with one was won. A school before draws settled a level match some other way, with a
  // word of its own in `decidedBy`: it is read as won, by the winner it names.
  const draw = v.winner === null && v.decidedBy === 'draw'
  if (!draw && !(isAB(v.winner) && typeof v.decidedBy === 'string' && v.decidedBy !== 'draw')) return null
  const kicks = v.kicks.map(parseKick)
  // A match with a kick that cannot be read cannot be replayed as it was: left out whole.
  if (kicks.some((k) => k === null)) return null
  return { id: v.id, date: v.date, round: v.round, a, b, goalsA: v.goalsA, goalsB: v.goalsB, winner: draw ? null : (v.winner as AB), decidedBy: draw ? 'draw' : 'kicks', kicks: kicks as PenaltyKick[] }
}

export function parseStanding(v: unknown): PlaygroundStanding | null {
  if (!isObject(v) || !isCount(v.rank) || v.rank < 1) return null
  const player = parsePlayer(v.player)
  if (!player || player.sparring) return null
  const counts = [v.played, v.wins, v.losses, v.goalsFor, v.goalsAgainst]
  if (!counts.every(isCount) || typeof v.goalDifference !== 'number') return null
  // A school before draws sends neither: no draws, and the points worked out the same way (3 a win, 1 a draw).
  const draws = isCount(v.draws) ? v.draws : 0
  const points = isCount(v.points) ? v.points : (v.wins as number) * 3 + draws
  return {
    rank: v.rank,
    player,
    played: v.played as number,
    wins: v.wins as number,
    draws,
    losses: v.losses as number,
    points,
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
    if (res.status === 404) {
      // A day not played at the new school: the old address is gone, and its 404 comes without the headers the browser
      // wants, so the browser fails it. The new address's 404 is the answer then.
      const old = await src.fetch(`${src.api}${OLD_RESULTS_PATH}${query}`, { signal: controller.signal }).catch(() => null)
      if (!old || old.status === 404) return 'none'
      res = old
    }
    if (res.status === 503) {
      const code = errorCode(await res.json().catch(() => null))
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

/** The hour of the school's clock the official matches start at. */
export const MATCH_HOUR = 21

/** The day of the next match: today, on a match day before it starts (`hour` is the school's clock); else the next one. */
export function nextMatchDay(today: string, hour: number): string {
  return isMatchDay(today) && hour < MATCH_HOUR ? today : matchDayAfter(today)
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
//
// Two kinds of round, never both called 轮: a match day pairs the students again and again, each time a 场 (第 1 场, every
// student playing one match in it); a match is played in rounds of penalties, each a 轮罚球 (第 3 轮罚球, from the sixth
// on 加赛).

/** 第 2 场: one of the day's pairings (`PlaygroundMatch.round`). */
export const pairingName = (round: number): string => `第 ${round} 场`

/** 第 3 轮罚球, a round of penalties in a match; from the sixth on, with 加赛 after it unless `extra: false`. */
export function kickRoundName(round: number, o: { extra?: boolean } = {}): string {
  const name = `第 ${round} 轮罚球`
  return round > REGULAR_ROUNDS && o.extra !== false ? `${name}（加赛）` : name
}

/** Whether the match went into the extra rounds. */
export const wentToExtraRounds = (m: Pick<PlaygroundMatch, 'kicks'>): boolean => m.kicks.some((k) => k.round > REGULAR_ROUNDS)

/*
 * How a match ended, when not in the five rounds: `howDecided`, `endTitle` and `endParts` are the only places that word
 * it, for the list, the end of the replay and screen readers alike. A match still level after the extra rounds is a draw.
 */

/** Whether the match was a draw. */
export const isDraw = (m: Pick<PlaygroundMatch, 'winner'>): boolean => m.winner === null

/** The last round of penalties of a match: 10 for a draw, as the school plays them. */
const lastRound = (m: Pick<PlaygroundMatch, 'kicks'>): number => m.kicks.at(-1)?.round ?? REGULAR_ROUNDS * 2

/** A short note beside a match in the list: 加赛分出胜负, 加赛后还是平, or null for none. */
export function howDecided(m: Pick<PlaygroundMatch, 'winner' | 'goalsA' | 'goalsB' | 'kicks'>): string | null {
  if (isDraw(m)) return '加赛后还是平'
  if (!wentToExtraRounds(m)) return null
  // A school before draws named a winner of a level match too.
  return m.goalsA === m.goalsB ? '加赛后判定胜负' : '加赛分出胜负'
}

/** The big words over the picture at the end of a replay. */
export const endTitle = (m: Pick<PlaygroundMatch, 'a' | 'b' | 'winner'>): string => (m.winner === null ? '平局' : `${playerText(m[m.winner])}赢了`)

/** Words with a side's name in them, for the page to lay the name out its own way. */
export type WordPart = { text: string } | { who: AB }

/** The end of a match, in parts: who won, and whether in the extra rounds; or a draw after them. */
export function endParts(m: PlaygroundMatch): WordPart[] {
  const score = `${m.goalsA}:${m.goalsB}`
  if (m.winner === null) return [{ text: `踢满 ${lastRound(m)} 轮罚球还是 ${score}，平局` }]
  if (m.goalsA === m.goalsB) return [{ who: m.winner }, { text: `赢，${score}，加赛后判定胜负` }]
  return [{ who: m.winner }, { text: `赢，${score}${wentToExtraRounds(m) ? '，在加赛里分出胜负' : ''}` }]
}

/** The end of a match, in plain words. */
export const endText = (m: PlaygroundMatch): string => endParts(m).map((p) => ('who' in p ? playerText(m[p.who]) : p.text)).join('')

/** A student's day in short: 7 分 · 2 胜 1 平 (the counts that are not 0). */
export function recordText(s: Pick<PlaygroundStanding, 'points' | 'wins' | 'draws' | 'losses'>): string {
  const counts = [
    [s.wins, '胜'],
    [s.draws, '平'],
    [s.losses, '负'],
  ] as const
  const parts = counts.filter(([n]) => n > 0).map(([n, w]) => `${n} ${w}`)
  return parts.length ? `${s.points} 分 · ${parts.join(' ')}` : `${s.points} 分`
}

/* --- A student among the day's. --- */

/** A side's name for the shared student name (lib/ui/student-name.ts): no number for the sparring partner and the anonymous. */
export const playerName = (p: PlaygroundPlayer, more: { className?: string } = {}): StudentNameInput => ({
  name: p.displayName,
  studentId: p.studentId,
  anonymous: p.sparring || p.anonymous,
  ...more,
})

/** A side's name as plain words, for a label or a sentence: 阿杰家的小鱼 #0037, or 陪练. */
export const playerText = (p: PlaygroundPlayer): string => studentNameText(playerName(p))

/** What is looked for: a student number (12, 0012 or #0012), or a part of a name. Null when nothing is. */
export interface PlayerQuery {
  text: string
  id: number | null
}

export function playerQuery(raw: string): PlayerQuery | null {
  const text = raw.trim().toLowerCase()
  if (!text) return null
  const digits = /^[#＃]?\s*(\d{1,9})$/.exec(text)
  return { text, id: digits ? Number(digits[1]) : null }
}

/** Whether `p` is a student looked for: by number, or with the words in the name (the sparring partner never). */
export function playerFound(p: PlaygroundPlayer, q: PlayerQuery): boolean {
  if (p.sparring) return false
  if (q.id !== null && !p.anonymous && p.studentId === q.id) return true
  return p.displayName.toLowerCase().includes(q.text)
}
