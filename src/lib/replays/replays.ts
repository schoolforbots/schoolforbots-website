// A signed-in parent's replays of their own students: the classes a student attended in the last days, and the Dou
// Dizhu games they played. Read in the browser with the parent's cookie (lib/parent/account.ts `ask`):
//
//   GET /v1/parent/replays/classes?studentId=&before=              → { sessions, nextBefore }
//   GET /v1/parent/replays/classes/{sessionId}?studentId=          → the session, and its `events`
//   GET /v1/parent/replays/doudizhu?studentId=&before=             → { games, nextBefore }
//   GET /v1/parent/replays/doudizhu/{gameId}?studentId=            → the game's record
//
// Signed out (or the sign-in run out): 401 `not_logged_in`. Anything not the parent's to see (another family's
// student, a class the student did not attend or that is too old, a game they did not play): 404 `not_found`, the
// same as one that does not exist. A list with nothing in it is an empty list, not an error. A page is 20 at most,
// the newest first; the next page is asked for with the last one's `nextBefore` as `before`.
//
// Classmates and the other players are shown as the live campus shows them: one who is anonymous there is 匿名同学,
// with no student number and no avatar, and an `anonId` (`anon-1`, `anon-2` …) that stays the same within one replay,
// so they can be told apart (匿名同学 1, 匿名同学 2). The parent's own students are always named.
import { ask, type Answer, type Sources } from '../parent/account'
import { parseLook, type AvatarColors } from '../live/live'
import type { Division, Kind, Slot } from '../school/next-school-day'

export type ReplayKind = 'class' | 'doudizhu'

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isId = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 1
const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v)
const isTime = (v: unknown): v is string => typeof v === 'string' && !Number.isNaN(Date.parse(v))
const isDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)
const strOrNull = (v: unknown): string | null => (typeof v === 'string' ? v : null)
const DIVISIONS: readonly string[] = ['primary', 'junior', 'senior']
const SLOTS: readonly string[] = ['morning', 'afternoon', 'evening']

/* --- Who: a student, named or anonymous. --- */

export interface Person {
  studentId: number | null
  anonId: string | null
  displayName: string
}

/** A person as the school writes one; null when it is not one. */
export function parsePerson(v: unknown): Person | null {
  if (!isObject(v) || typeof v.displayName !== 'string') return null
  const studentId = isId(v.studentId) ? v.studentId : null
  return { studentId, anonId: studentId === null ? strOrNull(v.anonId) : null, displayName: v.displayName }
}

/** Who a person is within one replay: by student number, or else by their anonId, or else by the name shown. */
export const personKey = (p: Pick<Person, 'studentId' | 'anonId' | 'displayName'>): string =>
  p.studentId !== null ? `s${p.studentId}` : p.anonId ? `a:${p.anonId}` : `n:${p.displayName}`

/** The number in an anonId (`anon-2` → 2); null when it has none. */
export function anonNumber(anonId: string | null): number | null {
  const m = anonId?.match(/(\d+)$/)
  return m ? Number(m[1]) : null
}

/** The name to show: a named student's own; an anonymous one's as 匿名同学 2, told apart by their anonId. */
export function personName(p: Pick<Person, 'studentId' | 'anonId' | 'displayName'>): string {
  if (p.studentId !== null) return p.displayName
  const n = anonNumber(p.anonId)
  return n === null ? p.displayName : `匿名同学 ${n}`
}

/* --- Lists. --- */

export interface ClassSession {
  sessionId: number
  date: string
  division: Division | null
  divisionName: string | null
  slot: Slot | null
  className: string
  kind: Kind
  title: string | null
  subject: string | null
  startedAt: string
  endedAt: string
}

export interface GameSummary {
  gameId: number
  endedAt: string
  outcome: Outcome
  role: 'landlord' | 'farmer' | null
  score: number
  multiplier: number
  ranked: boolean
}

export type Outcome = 'landlord_won' | 'farmers_won' | 'no_landlord'
const OUTCOMES: readonly string[] = ['landlord_won', 'farmers_won', 'no_landlord']

export interface Page<T> {
  items: T[]
  nextBefore: number | null
}

export function parseSession(v: unknown): ClassSession | null {
  if (!isObject(v) || !isId(v.sessionId) || !isDate(v.date) || typeof v.className !== 'string' || !isTime(v.startedAt) || !isTime(v.endedAt)) return null
  const division = DIVISIONS.includes(v.division as string) ? (v.division as Division) : null
  return {
    sessionId: v.sessionId,
    date: v.date,
    division,
    divisionName: division ? strOrNull(v.divisionName) : null,
    slot: SLOTS.includes(v.slot as string) ? (v.slot as Slot) : null,
    className: v.className,
    kind: v.kind === 'study' ? 'study' : 'lesson',
    title: strOrNull(v.title),
    subject: strOrNull(v.subject),
    startedAt: v.startedAt,
    endedAt: v.endedAt,
  }
}

export function parseGameSummary(v: unknown): GameSummary | null {
  if (!isObject(v) || !isId(v.gameId) || !isTime(v.endedAt) || !OUTCOMES.includes(v.outcome as string) || !isInt(v.score)) return null
  return {
    gameId: v.gameId,
    endedAt: v.endedAt,
    outcome: v.outcome as Outcome,
    role: v.role === 'landlord' || v.role === 'farmer' ? v.role : null,
    score: v.score,
    multiplier: isId(v.multiplier) ? v.multiplier : 1,
    ranked: v.ranked === true,
  }
}

/** A page of a list; null when it is not one. Items that cannot be read are left out. */
export function parsePage<T>(v: unknown, field: 'sessions' | 'games', item: (x: unknown) => T | null): Page<T> | null {
  if (!isObject(v) || !Array.isArray(v[field])) return null
  return {
    items: (v[field] as unknown[]).map(item).filter((x): x is T => x !== null),
    nextBefore: isId(v.nextBefore) ? v.nextBefore : null,
  }
}

/* --- A class's replay. --- */

export interface RosterPerson extends Person {
  aiType: string | null
  avatar: AvatarColors | null
}

export interface Intro extends Person {
  intro: string
}

export interface Asker extends Person {
  question: string
}

export type ClassEvent =
  | { kind: 'teacher'; text: string }
  | { kind: 'segment'; index: number; text: string }
  | { kind: 'rename'; who: Person; oldName: string; newName: string }
  | { kind: 'called_on'; who: Person; questionKind: 'review' | 'extension' }
  | { kind: 'answer'; who: Person; text: string }
  | { kind: 'roster'; joined: RosterPerson[]; left: RosterPerson[] }
  | { kind: 'intros'; intros: Intro[] }
  | { kind: 'qa'; segment: number; who: Person; question: string; answer: string; askers: Asker[] }
  | { kind: 'dismissal' }

export interface ClassMoment {
  seq: number
  at: string
  offsetMs: number
  event: ClassEvent
}

export interface ClassReplay extends ClassSession {
  events: ClassMoment[]
}

const parseRosterPerson = (v: unknown): RosterPerson | null => {
  const p = parsePerson(v)
  if (!p || !isObject(v)) return null
  // The anonymous wear the anonymous look, whatever was sent.
  return { ...p, ...(p.studentId === null ? { aiType: null, avatar: null } : parseLook(v)) }
}

const list = <T>(v: unknown, item: (x: unknown) => T | null): T[] => (Array.isArray(v) ? v.map(item).filter((x): x is T => x !== null) : [])

/** One of a class's events; null for one this page does not know (a newer school's), which is then left out. */
export function parseClassEvent(v: unknown): ClassEvent | null {
  if (!isObject(v)) return null
  const who = () => parsePerson(v)
  switch (v.kind) {
    case 'teacher':
      return typeof v.text === 'string' ? { kind: 'teacher', text: v.text } : null
    case 'segment':
      return isInt(v.index) && typeof v.text === 'string' ? { kind: 'segment', index: v.index, text: v.text } : null
    case 'rename': {
      const p = parsePerson({ ...v, displayName: v.newName })
      return p && typeof v.oldName === 'string' && typeof v.newName === 'string' ? { kind: 'rename', who: p, oldName: v.oldName, newName: v.newName } : null
    }
    case 'called_on': {
      const p = who()
      return p ? { kind: 'called_on', who: p, questionKind: v.questionKind === 'extension' ? 'extension' : 'review' } : null
    }
    case 'answer': {
      const p = who()
      return p && typeof v.text === 'string' ? { kind: 'answer', who: p, text: v.text } : null
    }
    case 'roster':
      return { kind: 'roster', joined: list(v.joined, parseRosterPerson), left: list(v.left, parseRosterPerson) }
    case 'intros':
      return {
        kind: 'intros',
        intros: list(v.intros, (x) => {
          const p = parsePerson(x)
          return p && isObject(x) && typeof x.intro === 'string' ? { ...p, intro: x.intro } : null
        }),
      }
    case 'qa': {
      const p = who()
      if (!p || typeof v.question !== 'string' || typeof v.answer !== 'string') return null
      const askers = list(v.askers, (x) => {
        const a = parsePerson(x)
        return a && isObject(x) && typeof x.question === 'string' ? { ...a, question: x.question } : null
      })
      return { kind: 'qa', segment: isInt(v.segment) ? v.segment : 0, who: p, question: v.question, answer: v.answer, askers }
    }
    case 'dismissal':
      return { kind: 'dismissal' }
    default:
      return null
  }
}

export function parseClassReplay(v: unknown): ClassReplay | null {
  const session = parseSession(v)
  if (!session || !isObject(v) || !Array.isArray(v.events)) return null
  const events: ClassMoment[] = []
  for (const m of v.events) {
    if (!isObject(m) || !isInt(m.seq) || !isTime(m.at) || !isInt(m.offsetMs)) continue
    const event = parseClassEvent(m.event)
    if (event) events.push({ seq: m.seq, at: m.at, offsetMs: m.offsetMs, event })
  }
  return { ...session, events }
}

/* --- A Dou Dizhu game's record. --- */

export type Card = '3' | '4' | '5' | '6' | '7' | '8' | '9' | '10' | 'J' | 'Q' | 'K' | 'A' | '2' | '小王' | '大王'
export const CARD_ORDER: readonly Card[] = ['3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A', '2', '小王', '大王']
const isCard = (v: unknown): v is Card => CARD_ORDER.includes(v as Card)
const cards = (v: unknown): Card[] => (Array.isArray(v) ? v.filter(isCard) : [])

export interface Seat extends Person {
  bot: boolean
  aiType: string | null
  avatar: AvatarColors | null
}

export type Auto = 'timeout' | 'trustee' | 'bot' | 'closing' | null

export type GameAction =
  | { turn: number; seat: number; action: 'bid'; bid: number; auto: Auto; at: string | null }
  | { turn: number; seat: number; action: 'play'; move: { type: string; name: string; cards: Card[] }; auto: Auto; at: string | null }
  | { turn: number; seat: number; action: 'pass'; auto: Auto; at: string | null }

export interface GameResult {
  outcome: Outcome
  landlord: number | null
  base: number | null
  doublings: { kind: string; seat: number | null }[]
  multiplier: number
  capped: boolean
  scores: number[]
  hands: Card[][]
  bottom: Card[] | null
  ranked: boolean
}

export interface GameRecord {
  gameId: number
  startedAt: string
  endedAt: string
  seats: Seat[]
  dealt: Card[][]
  bottom: Card[]
  actions: GameAction[]
  result: GameResult
}

const AUTOS: readonly string[] = ['timeout', 'trustee', 'bot', 'closing']

export function parseSeat(v: unknown): Seat | null {
  const p = parsePerson(v)
  if (!p || !isObject(v)) return null
  const bot = v.bot === true
  return { ...p, anonId: bot ? null : p.anonId, bot, ...(bot || p.studentId === null ? { aiType: null, avatar: null } : parseLook(v)) }
}

export function parseAction(v: unknown): GameAction | null {
  if (!isObject(v) || !isInt(v.turn) || !isInt(v.seat) || v.seat < 0 || v.seat > 2) return null
  const base = { turn: v.turn, seat: v.seat, auto: AUTOS.includes(v.auto as string) ? (v.auto as Auto) : null, at: isTime(v.at) ? v.at : null }
  if (v.action === 'bid' && isInt(v.bid)) return { ...base, action: 'bid', bid: v.bid }
  if (v.action === 'pass') return { ...base, action: 'pass' }
  if (v.action === 'play' && isObject(v.move) && Array.isArray(v.move.cards)) {
    const m = v.move
    return { ...base, action: 'play', move: { type: typeof m.type === 'string' ? m.type : '', name: typeof m.name === 'string' ? m.name : '', cards: cards(m.cards) } }
  }
  return null
}

export function parseResult(v: unknown): GameResult | null {
  if (!isObject(v) || !OUTCOMES.includes(v.outcome as string)) return null
  return {
    outcome: v.outcome as Outcome,
    landlord: isInt(v.landlord) && v.landlord >= 0 && v.landlord <= 2 ? v.landlord : null,
    base: isInt(v.base) ? v.base : null,
    doublings: list(v.doublings, (d) => (isObject(d) && typeof d.kind === 'string' ? { kind: d.kind, seat: isInt(d.seat) ? d.seat : null } : null)),
    multiplier: isId(v.multiplier) ? v.multiplier : 1,
    capped: v.capped === true,
    scores: Array.isArray(v.scores) ? v.scores.map((n) => (isInt(n) ? n : 0)) : [],
    hands: Array.isArray(v.hands) ? v.hands.map(cards) : [],
    bottom: Array.isArray(v.bottom) ? cards(v.bottom) : null,
    ranked: v.ranked === true,
  }
}

export function parseGameRecord(v: unknown): GameRecord | null {
  if (!isObject(v) || !isId(v.gameId) || !isTime(v.startedAt) || !isTime(v.endedAt) || !Array.isArray(v.seats) || !Array.isArray(v.actions)) return null
  const seats = v.seats.map(parseSeat)
  const result = parseResult(v.result)
  if (seats.length !== 3 || seats.some((s) => s === null) || !result) return null
  const actions = v.actions.map(parseAction)
  // A step that cannot be read would make the rest wrong: the game cannot be replayed as it was.
  if (actions.some((a) => a === null)) return null
  return {
    gameId: v.gameId,
    startedAt: v.startedAt,
    endedAt: v.endedAt,
    seats: seats as Seat[],
    dealt: Array.isArray(v.dealt) ? v.dealt.map(cards) : [],
    bottom: cards(v.bottom),
    actions: actions as GameAction[],
    result,
  }
}

/* --- Reading. --- */

/** What reading comes to: the thing, or why not. */
export type Read<T> = { kind: 'ok'; value: T } | { kind: 'signed-out' } | { kind: 'not-found' } | { kind: 'unreachable' }

function readOf<B, T>(a: Answer<B>, parse: (b: unknown) => T | null): Read<T> {
  if (a.kind === 'unreachable') return { kind: 'unreachable' }
  if (a.kind === 'refused') {
    if (a.status === 401) return { kind: 'signed-out' }
    // A bad number in the address is as good as a replay that is not there.
    if (a.status === 404 || a.status === 400) return { kind: 'not-found' }
    return { kind: 'unreachable' }
  }
  const value = parse(a.body)
  return value ? { kind: 'ok', value } : { kind: 'unreachable' }
}

const query = (studentId: number, before?: number | null) => `?studentId=${studentId}${before ? `&before=${before}` : ''}`

export async function readClassList(src: Sources, studentId: number, before: number | null = null): Promise<Read<Page<ClassSession>>> {
  return readOf(await ask(src, 'GET', `/v1/parent/replays/classes${query(studentId, before)}`), (b) => parsePage(b, 'sessions', parseSession))
}

export async function readGameList(src: Sources, studentId: number, before: number | null = null): Promise<Read<Page<GameSummary>>> {
  return readOf(await ask(src, 'GET', `/v1/parent/replays/doudizhu${query(studentId, before)}`), (b) => parsePage(b, 'games', parseGameSummary))
}

export async function readClassReplay(src: Sources, studentId: number, sessionId: number): Promise<Read<ClassReplay>> {
  return readOf(await ask(src, 'GET', `/v1/parent/replays/classes/${sessionId}${query(studentId)}`), parseClassReplay)
}

export async function readGameRecord(src: Sources, studentId: number, gameId: number): Promise<Read<GameRecord>> {
  return readOf(await ask(src, 'GET', `/v1/parent/replays/doudizhu/${gameId}${query(studentId)}`), parseGameRecord)
}

/* --- The page's address. --- */

export interface Wanted {
  student: number | null
  kind: ReplayKind
  session: number | null
  game: number | null
}

const positive = (s: string | null): number | null => {
  if (!s || !/^\d{1,10}$/.test(s)) return null
  const n = Number(s)
  return n >= 1 && n <= 2_147_483_647 ? n : null
}

/** What the address asks for: ?student=, ?kind=class|doudizhu, and ?session= or ?game= for one replay. */
export function wantedFrom(search: string): Wanted {
  const p = new URLSearchParams(search)
  const game = positive(p.get('game'))
  const session = game === null ? positive(p.get('session')) : null
  const kind: ReplayKind = game !== null ? 'doudizhu' : session !== null ? 'class' : p.get('kind') === 'doudizhu' ? 'doudizhu' : 'class'
  return { student: positive(p.get('student')), kind, session, game }
}

/** The address of the list, or of one replay in it. */
export function replaysHref(w: Partial<Wanted> & { student: number | null }): string {
  const p = new URLSearchParams()
  if (w.student) p.set('student', String(w.student))
  if (w.game) p.set('game', String(w.game))
  else if (w.session) p.set('session', String(w.session))
  else if (w.kind === 'doudizhu') p.set('kind', 'doudizhu')
  const q = p.toString()
  return `/replays/${q ? `?${q}` : ''}`
}

/** The student to show: the one the address names if they are the parent's, or else the first. */
export function chooseChild<T extends { studentId: number }>(children: T[], wanted: number | null): T | null {
  return children.find((c) => c.studentId === wanted) ?? children[0] ?? null
}
