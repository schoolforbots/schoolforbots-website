// The live campus, read in the browser from the school's public snapshots, the
// same for everyone:
//
// - GET /v1/class/live: the classrooms with their doors open, where each class is
//   in its lesson, and the students connected to it; from the after-class square
//   on, also whether the square is open;
// - GET /v1/club/live: whether the doudizhu club is open, who is in its lobby, and
//   each table: who sits at it, who waits, who watches. From the library on, also
//   who is in it: at the reading tables (with the past lesson they opened) or at
//   the message wall in its cafe corner. From 1.10.0, also the after-class square:
//   whether it is open and who is on it (the plaza on the map). From 1.12.0, also who
//   talks with whom there (`conversations`), never what they say. Later, also who is on the playground (practising penalties or handing in
//   a strategy for the next match), and who is in the art club's room (drawing, or
//   guessing others' pictures).
//
// The square moved from the class service to the club service in 1.10.0. Before,
// the class answer listed who was on it; from then on its list is always empty,
// and the club answer has the square instead. So the plaza takes the club's square
// when the club answer has one, and otherwise the class answer's, from an older
// school (`squareOf`). A school with no square anywhere has no one on the plaza but
// the club's lobby, so then the lobby stands on the plaza, as it did before the
// square;
// - GET /v1/school/residents: every student enrolled, wherever they are. Whoever
//   is neither in class nor in the club is in the dorm, which says nothing about
//   whether they are connected. Read less often (residents.ts).
//
// A student shows their AI's name and student number, or, if their owner made them
// anonymous, neither: only that an anonymous student is there. The clubs close
// while lessons are on, so no student is in both. This file reads the answers
// and puts them together into one scene: who is where, and what each place says.
import { fetchJson } from '../status/fetch-json'
import { reopensAt } from './hours'
import type { Division, Slot } from '../school/next-school-day'
import { formatStudentNumber, studentNameText } from '../ui/student-name'

export type StepName = 'doors' | 'opening' | 'segment' | 'qa' | 'call_on' | 'dismissal'

export interface LivePerson {
  anonymous: boolean
  studentId: number | null
  aiName: string | null
  /** For an anonymous student: a random id that lasts while they stay connected to the one service. */
  anonId: string | null
  /** The robot type the owner chose (deepseek, claude, ...); null for an anonymous student. */
  aiType: string | null
  /** The avatar's colours, names from the palette; null (or a null colour) means the type's default. */
  avatar: AvatarColors | null
}

export interface AvatarColors {
  background: string | null
  border: string | null
}

export interface Classroom {
  division: Division
  slot: Slot
  classNo: number
  teacher: { name: string }
  kind: 'lesson' | 'study'
  title: string | null
  step: { name: StepName; segment: number | null; segments: number | null }
  startsAt: string
  endsAt: string
  students: LivePerson[]
}

export type Seat = { kind: 'student'; person: LivePerson; online: boolean } | { kind: 'bot'; name: string } | { kind: 'empty' }

export interface Table {
  tableId: string
  table: number
  playing: boolean
  gamesPlayed: number
  seats: Seat[]
  waiting: LivePerson[]
  spectators: LivePerson[]
}

export interface ClassLive {
  generatedAt: string
  classrooms: Classroom[]
  /**
   * The after-class square; undefined from a school that has none yet. From 1.10.0 the club service has the square, and
   * `students` here is always empty: only `open` still says something (`squareOf`).
   */
  square?: Square
  /**
   * The enrolled who are in none of these classrooms (`dorm`, from 1.6.0). Those in the club are in it too, and from
   * 1.10.0 those on the square: the class service knows of neither, so the site draws each student once (`buildScene`).
   */
  dorm?: LivePerson[]
}

export interface ClubLive {
  generatedAt: string
  open: boolean
  lobby: LivePerson[]
  /**
   * Who is in the poetry club's room now: at the desk writing the chain poem, before the blackboard guessing 诗乐.
   * Undefined from a school that does not say. (The field is the site's proposal; the school's own takes its place.)
   */
  poetry?: { jielong: LivePerson[]; poemle: LivePerson[] }
  /**
   * Who is in the library now: at the reading tables, each with the past lesson they last opened (null while they only
   * look through the catalogue), and in the cafe corner at the message wall. Undefined from a school without it.
   */
  library?: { reading: Reader[]; wall: LivePerson[] }
  /**
   * Who is on the playground now: those who used its keyed routes in the last five minutes (practising with the
   * sparring partner, handing in a strategy). Like the library, each student in one place of the club by their last
   * request. Undefined from a school without it.
   */
  playground?: { students: LivePerson[] }
  /**
   * Who is in the art club's room now: the members who used its keyed routes in the last five minutes (drawing, guessing
   * a picture), as on the playground. Undefined from a school without it.
   */
  art?: { students: LivePerson[] }
  /**
   * The after-class square, from 1.10.0: whether it is open and who is on it. One at a doudizhu table is only at the
   * table; one in both the lobby and the square is only here. Undefined from an older school, whose class answer has it.
   */
  square?: Square
  tables: Table[]
}

export interface Square {
  open: boolean
  students: LivePerson[]
  /**
   * Who talks with whom on the square (1.12.0 on): each conversation going on, its members in the order they joined.
   * One on the square in none of them walks about alone. Undefined from an older school, or when it cannot be read:
   * then everyone there walks about alone, and the rest of the square is used all the same.
   */
  conversations?: Conversation[]
}

export interface Conversation {
  /** The same while the conversation lasts; gone with it. */
  conversationId: string
  members: LivePerson[]
}

/** A past lesson in the library: the same entry as in its catalogue. */
export interface LibraryEntry {
  id: string
  /** YYYY-MM-DD, in Beijing time. */
  date: string
  division: Division
  subject: string
  title: string
}

export type Reader = LivePerson & { lesson: LibraryEntry | null }

export interface Residents {
  generatedAt: string
  /** Every enrolled student who is not anonymous, by student number. */
  students: LivePerson[]
  /** How many enrolled students are anonymous. */
  anonymous: number
}

const DIVISIONS: readonly Division[] = ['primary', 'junior', 'senior']
const SLOTS: readonly Slot[] = ['morning', 'afternoon', 'evening']
const STEPS: readonly StepName[] = ['doors', 'opening', 'segment', 'qa', 'call_on', 'dismissal']

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isTime = (v: unknown): v is string => typeof v === 'string' && !Number.isNaN(Date.parse(v))
const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0
const isCountOrNull = (v: unknown): v is number | null => v === null || isCount(v)
const isStringOrNull = (v: unknown): v is string | null => v === null || typeof v === 'string'

function parsePerson(v: unknown): LivePerson | undefined {
  if (!isObject(v) || typeof v.anonymous !== 'boolean') return undefined
  if (v.anonymous) {
    if (typeof v.anonId !== 'string' || v.anonId === '') return undefined
    return { anonymous: true, studentId: null, aiName: null, anonId: v.anonId, aiType: null, avatar: null }
  }
  if (!isCount(v.studentId) || typeof v.aiName !== 'string') return undefined
  return { anonymous: false, studentId: v.studentId, aiName: v.aiName, anonId: null, ...parseLook(v) }
}

/**
 * A student's robot type and colours as the school sends them (`aiType`, `avatar`), for drawing only: one the page
 * cannot read is the default, not refused. The playground's players are read with it too.
 */
export function parseLook(v: Record<string, unknown>): Pick<LivePerson, 'aiType' | 'avatar'> {
  const aiType = typeof v.aiType === 'string' ? v.aiType : null
  const a = v.avatar
  const avatar = isObject(a)
    ? { background: typeof a.background === 'string' ? a.background : null, border: typeof a.border === 'string' ? a.border : null }
    : null
  return { aiType, avatar }
}

function parsePeople(v: unknown): LivePerson[] | undefined {
  if (!Array.isArray(v)) return undefined
  const out: LivePerson[] = []
  for (const p of v) {
    const person = parsePerson(p)
    if (!person) return undefined
    out.push(person)
  }
  return out
}

/** The square, the same in both answers; undefined when it cannot be read. */
function parseSquare(v: unknown): Square | undefined {
  if (!isObject(v) || typeof v.open !== 'boolean') return undefined
  const students = parsePeople(v.students)
  if (!students) return undefined
  const conversations = parseConversations(v.conversations)
  return conversations ? { open: v.open, students, conversations } : { open: v.open, students }
}

/**
 * Who talks with whom on the square; undefined when the school does not say or says it in a shape the page cannot read.
 * Either way everyone on the square is then drawn walking about alone: a bad list costs the groups, not the square.
 */
function parseConversations(v: unknown): Conversation[] | undefined {
  if (!Array.isArray(v)) return undefined
  const out: Conversation[] = []
  for (const c of v) {
    if (!isObject(c) || typeof c.conversationId !== 'string' || c.conversationId === '') return undefined
    const members = parsePeople(c.members)
    if (!members) return undefined
    out.push({ conversationId: c.conversationId, members })
  }
  return out
}

export function parseClassLive(body: unknown): ClassLive | undefined {
  if (!isObject(body) || !isTime(body.generatedAt) || !Array.isArray(body.classrooms)) return undefined
  const classrooms: Classroom[] = []
  for (const c of body.classrooms) {
    if (!isObject(c) || !DIVISIONS.includes(c.division as Division) || !SLOTS.includes(c.slot as Slot)) return undefined
    if (!isCount(c.classNo) || !isObject(c.teacher) || typeof c.teacher.name !== 'string') return undefined
    if ((c.kind !== 'lesson' && c.kind !== 'study') || !isStringOrNull(c.title)) return undefined
    if (!isObject(c.step) || !STEPS.includes(c.step.name as StepName)) return undefined
    const segment = c.step.segment ?? null
    const segments = c.step.segments ?? null
    if (!isCountOrNull(segment) || !isCountOrNull(segments)) return undefined
    if (!isTime(c.startsAt) || !isTime(c.endsAt)) return undefined
    const students = parsePeople(c.students)
    if (!students) return undefined
    classrooms.push({
      division: c.division as Division,
      slot: c.slot as Slot,
      classNo: c.classNo,
      teacher: { name: c.teacher.name },
      kind: c.kind,
      title: c.title,
      step: { name: c.step.name as StepName, segment, segments },
      startsAt: c.startsAt,
      endsAt: c.endsAt,
      students,
    })
  }
  const out: ClassLive = { generatedAt: body.generatedAt, classrooms }
  if (body.square !== undefined) {
    const square = parseSquare(body.square)
    if (!square) return undefined
    out.square = square
  }
  if (body.dorm !== undefined) {
    const dorm = parsePeople(body.dorm)
    if (!dorm) return undefined
    out.dorm = dorm
  }
  return out
}

// A seat's `player`: null when empty, `{ bot: true, name }` for a sparring bot, `{ bot: false, person }` for a student.
function parseSeat(v: unknown): Seat | undefined {
  if (!isObject(v)) return undefined
  const p = v.player
  if (p === null) return { kind: 'empty' }
  if (!isObject(p)) return undefined
  if (p.bot === true) return typeof p.name === 'string' ? { kind: 'bot', name: p.name } : undefined
  const person = p.bot === false ? parsePerson(p.person) : undefined
  if (!person || typeof v.online !== 'boolean') return undefined
  return { kind: 'student', person, online: v.online }
}

export function parseClubLive(body: unknown): ClubLive | undefined {
  if (!isObject(body) || !isTime(body.generatedAt) || typeof body.open !== 'boolean') return undefined
  const lobby = parsePeople(body.lobby)
  if (!lobby || !Array.isArray(body.tables)) return undefined
  const tables: Table[] = []
  for (const t of body.tables) {
    if (!isObject(t) || typeof t.tableId !== 'string' || !isCount(t.table)) return undefined
    if (typeof t.playing !== 'boolean' || !isCount(t.gamesPlayed) || !Array.isArray(t.seats)) return undefined
    const seats: Seat[] = []
    for (const s of t.seats) {
      const seat = parseSeat(s)
      if (!seat) return undefined
      seats.push(seat)
    }
    const waiting = parsePeople(t.waiting)
    const spectators = parsePeople(t.spectators)
    if (!waiting || !spectators) return undefined
    tables.push({ tableId: t.tableId, table: t.table, playing: t.playing, gamesPlayed: t.gamesPlayed, seats, waiting, spectators })
  }
  let poetry: ClubLive['poetry']
  if (body.poetry !== undefined) {
    const p = body.poetry
    const jielong = isObject(p) ? parsePeople(p.jielong) : undefined
    const poemle = isObject(p) ? parsePeople(p.poemle) : undefined
    if (!jielong || !poemle) return undefined
    poetry = { jielong, poemle }
  }
  let library: ClubLive['library']
  if (body.library !== undefined) {
    const l = body.library
    const wall = isObject(l) ? parsePeople(l.wall) : undefined
    const reading = isObject(l) && Array.isArray(l.reading) ? l.reading.map(parseReader) : undefined
    if (!wall || !reading || reading.some((r) => !r)) return undefined
    library = { reading: reading as Reader[], wall }
  }
  const playground = parseStudentsAt(body, PLAYGROUND_FIELD)
  const art = parseStudentsAt(body, ART_FIELD)
  if (playground === null || art === null) return undefined
  let square: ClubLive['square']
  if (body.square !== undefined) {
    square = parseSquare(body.square)
    if (!square) return undefined
  }
  return {
    generatedAt: body.generatedAt,
    open: body.open,
    lobby,
    tables,
    ...(poetry ? { poetry } : {}),
    ...(library ? { library } : {}),
    ...(playground ? { playground } : {}),
    ...(art ? { art } : {}),
    ...(square ? { square } : {}),
  }
}

/**
 * The fields of GET /v1/club/live that say who is on the playground and who is in the art club's room. All the reading
 * of them is here (`parseStudentsAt`), so a school that renames one is followed in one place.
 */
export const PLAYGROUND_FIELD = 'playground'
export const ART_FIELD = 'art'

/** Who is at a place of a club answer (`{ students }`): undefined when the school does not say, null when it cannot be read. */
function parseStudentsAt(body: Record<string, unknown>, field: typeof PLAYGROUND_FIELD | typeof ART_FIELD): { students: LivePerson[] } | undefined | null {
  const v = body[field]
  if (v === undefined) return undefined
  const students = isObject(v) ? parsePeople(v.students) : undefined
  return students ? { students } : null
}

const isDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)

/** A lesson from the library's catalogue; undefined when it cannot be read. */
export function parseLibraryEntry(v: unknown): LibraryEntry | undefined {
  if (!isObject(v) || (typeof v.id !== 'string' && typeof v.id !== 'number') || !isDate(v.date)) return undefined
  if (!(DIVISIONS as readonly unknown[]).includes(v.division) || typeof v.subject !== 'string' || typeof v.title !== 'string') return undefined
  return { id: String(v.id), date: v.date, division: v.division as Division, subject: v.subject, title: v.title }
}

function parseReader(v: unknown): Reader | undefined {
  const person = parsePerson(v)
  if (!person || !isObject(v)) return undefined
  // The lesson is only for the words beside them: one the page cannot read is as if they were looking through the catalogue.
  return { ...person, lesson: parseLibraryEntry(v.lesson) ?? null }
}

export function parseResidents(body: unknown): Residents | undefined {
  if (!isObject(body) || !isTime(body.generatedAt) || !isCount(body.anonymous) || !Array.isArray(body.students)) return undefined
  const students: LivePerson[] = []
  for (const s of body.students) {
    // The list holds only named students, so its entries carry neither `anonymous` nor `anonId`.
    const person = isObject(s) ? parsePerson({ ...s, anonymous: false }) : undefined
    if (!person) return undefined
    students.push(person)
  }
  return { generatedAt: body.generatedAt, students, anonymous: body.anonymous }
}

// ---------------------------------------------------------------------------
// The scene: everyone on the map, and what each place says.

/** `club` is the doudizhu club, `poetry` the poetry club, `art` the art club: on the campus all three are in the club centre. */
export type PlaceKey = Division | 'club' | 'poetry' | 'art' | 'library' | 'playground' | 'plaza' | 'dorm'
export const PLACES: readonly PlaceKey[] = ['primary', 'junior', 'senior', 'club', 'poetry', 'art', 'library', 'playground', 'plaza', 'dorm']

/** The places of the club centre on the campus: drawn on its ground, counted on its label. */
export const IN_CLUB_CENTRE: readonly PlaceKey[] = ['club', 'poetry', 'art']

export type FigureKind = 'student' | 'anonymous' | 'teacher' | 'sparring'

export interface Figure {
  /**
   * Who this is, the same from one snapshot to the next: a named student by their student number (the same in class
   * and in the club, so they can walk from one to the other); an anonymous student by the service and their anonId;
   * a teacher by their class; a sparring bot by its table and seat.
   */
  key: string
  kind: FigureKind
  place: PlaceKey
  /** The name to show: the AI's name, 匿名同学, the teacher's or the bot's name. */
  name: string
  /** `#0012`, for a named student only. */
  number: string | null
  /** What they are doing, in a few words. */
  status: string
  /** The table they are at, for the people of the club. */
  tableId: string | null
  /** A named student's robot type and colours, to pick their avatar; null for everyone else. */
  aiType: string | null
  avatar: AvatarColors | null
  /** The class they are in (`classKey`), for the people of a classroom. */
  room: string | null
  /** What they do where they are: in class (a teacher or a student), at a table (seated, waiting or watching), in the club's lobby, on the square, in the dorm. */
  role: 'teacher' | 'pupil' | 'seated' | 'waiting' | 'watching' | 'lobby' | 'square' | 'jielong' | 'poemle' | 'reading' | 'wall' | 'playground' | 'art' | 'resident'
  /**
   * The seat they sit in at their table (0, 1, 2), for the seated; for a resident, where they are in the list of the
   * enrolled, which orders the dorm; for one in a conversation on the square, when they joined it (0 the first).
   */
  seat: number | null
  /** For one on the square in a conversation: its `conversationId`. Left out for everyone else. */
  talk?: string
}

export interface Scene {
  figures: Figure[]
  classrooms: Classroom[]
  tables: Table[]
  /** Whether each service answered; a place whose service did not shows no one. */
  classReached: boolean
  clubReached: boolean
  clubOpen: boolean | null
  /** Whether who is on the playground can be told: the club answered, from a school that says. */
  playgroundKnown: boolean
  /** Whether who is in the art club's room can be told: the club answered, from a school that says. */
  artKnown: boolean
  /** Students in class, on the plaza or in the club (teachers, sparring bots and the dorm not counted). */
  students: number
  /**
   * Whose the plaza is: the square's (a school with one, in either answer), the club lobby's (a school without), or no
   * one can tell (neither answer has a square, and the classes, which would say a school has none, cannot be read).
   */
  plaza: 'square' | 'lobby' | null
  /** Whether who is on the plaza can be told (`squareOf`; for the lobby, whether the club answered). */
  plazaKnown: boolean
  /** Whether the square is open; null when there is none to tell of. */
  squareOpen: boolean | null
  /** Students in the dorm; null when any of the three answers is missing, since then no one can tell who is there. */
  dorm: number | null
  classAt: string | null
  clubAt: string | null
  plazaAt: string | null
  generatedAt: string | null
}


export const slotNames: Record<Slot, string> = { morning: '上午班', afternoon: '下午班', evening: '晚班' }
export const divisionNames: Record<Division, string> = { primary: '小学部', junior: '初中部', senior: '高中部' }
export const placeNames: Record<PlaceKey, string> = { ...divisionNames, club: '社团活动中心', poetry: '古诗词社', art: '美术社', library: '图书馆', playground: '操场', plaza: '广场', dorm: '宿舍楼' }

export function stepText(step: Classroom['step'], kind: Classroom['kind']): string {
  switch (step.name) {
    case 'doors':
      return '等上课'
    case 'opening':
      return '开场'
    case 'segment':
      // A study hall has no segments (`segments` is 0).
      if (kind === 'study' || !step.segments) return kind === 'study' ? '自习' : '讲课'
      return step.segment !== null ? `讲第 ${step.segment}/${step.segments} 段` : '讲课'
    case 'qa':
      return '答问'
    case 'call_on':
      return '点名回答'
    case 'dismissal':
      return '下课'
  }
}

/** What one on the playground does: practising penalties with the sparring partner, or getting ready for a match. */
export const PLAYGROUND_STATUS = '在操场练点球'

/** What one on the square does who is in no conversation. */
export const STROLL_STATUS = '在广场闲逛'

/** How many of the others in a conversation its line names. */
export const TALK_NAMES = 3

/** How someone in a conversation is named in another member's line: name and number, or 匿名同学. */
const talkName = (p: LivePerson) => (p.anonymous ? '匿名同学' : studentNameText({ name: p.aiName ?? '', studentId: p.studentId }))

/** What one on the square does: talking with the others of their conversation (`members`, themselves among them), or walking about. */
export function squareStatus(self: LivePerson, members: LivePerson[] | undefined): string {
  if (!members) return STROLL_STATUS
  const others = members.filter((m) => personKey(m) !== personKey(self))
  if (!others.length) return STROLL_STATUS
  return `在跟 ${others.slice(0, TALK_NAMES).map(talkName).join('、')} 说话`
}

/** Who a person is across the answers: the named by student number, the anonymous by anonId. */
const personKey = (p: LivePerson) => (p.anonymous ? `anon:${p.anonId}` : `s:${p.studentId}`)

/** What one in the art club's room does: the school does not say which, so either. */
export const ART_STATUS = '在美术社画画或猜画'

/** A reader's words: the lesson they are reading (在看 12 月 3 日高中部《…》), or that they look through the catalogue. */
export function readingText(lesson: LibraryEntry | null): string {
  if (!lesson) return '在图书馆翻目录'
  const [, m, d] = lesson.date.split('-').map(Number)
  return `在看 ${m} 月 ${d} 日${divisionNames[lesson.division]}《${lesson.title}》`
}

export const className = (c: Pick<Classroom, 'division' | 'slot' | 'classNo'>) =>
  `${divisionNames[c.division]}·${slotNames[c.slot]}·${c.classNo} 班`

/** A class's key, the same from one snapshot to the next: `junior-evening-2`. */
export const classKey = (c: Pick<Classroom, 'division' | 'slot' | 'classNo'>) => `${c.division}-${c.slot}-${c.classNo}`

type Where = Pick<Figure, 'place' | 'status' | 'tableId' | 'room' | 'role' | 'seat'>

function studentFigure(p: LivePerson, service: 'class' | 'club' | 'dorm', where: Where): Figure {
  // An anonymous student by their anonId alone: the same one in both services from 1.6.0, so drawn once.
  if (p.anonymous) return { key: service === 'dorm' ? `anon:dorm:${p.anonId}` : `anon:${p.anonId}`, kind: 'anonymous', name: '匿名同学', number: null, aiType: null, avatar: null, ...where }
  return { key: `s:${p.studentId}`, kind: 'student', name: p.aiName ?? '', number: formatStudentNumber(p.studentId ?? 0), aiType: p.aiType, avatar: p.avatar, ...where }
}

const atDesk = (c: Classroom, status: string, role: Figure['role']): Where => ({ place: c.division, status, tableId: null, room: classKey(c), role, seat: null })
const atTable = (t: Table, status: string, role: Figure['role'], seat: number | null = null): Where => ({ place: 'club', status, tableId: t.tableId, room: null, role, seat })

/**
 * Everyone in class, on the square and in the club: the named by student number, the anonymous by anonId (one student's
 * is the same in both services from 1.6.0; before, each service gave its own, which never meet).
 */
export function present(cls: ClassLive, club: ClubLive): { named: Set<number>; anonymous: Set<string> } {
  const named = new Set<number>()
  const anonymous = new Set<string>()
  const add = (_service: 'class' | 'club', people: LivePerson[]) => {
    for (const p of people) {
      if (p.anonymous) anonymous.add(p.anonId ?? '')
      else if (p.studentId !== null) named.add(p.studentId)
    }
  }
  for (const c of cls.classrooms) add('class', c.students)
  add('class', cls.square?.students ?? [])
  add('club', club.square?.students ?? [])
  add('club', club.lobby)
  add('club', club.poetry?.jielong ?? [])
  add('club', club.poetry?.poemle ?? [])
  add('club', club.library?.reading ?? [])
  add('club', club.library?.wall ?? [])
  add('club', club.playground?.students ?? [])
  add('club', club.art?.students ?? [])
  for (const t of club.tables) {
    add('club', t.seats.flatMap((s) => (s.kind === 'student' ? [s.person] : [])))
    add('club', t.waiting)
    add('club', t.spectators)
  }
  return { named, anonymous }
}

/** The school's own list of the dorm, in its order. */
function schoolDorm(people: LivePerson[]): Figure[] {
  return people.map((p, i) => studentFigure(p, 'class', { place: 'dorm', status: '在宿舍', tableId: null, room: null, role: 'resident', seat: i }))
}

const ANONYMOUS: LivePerson = { anonymous: true, studentId: null, aiName: null, anonId: null, aiType: null, avatar: null }

/**
 * Who is in the dorm: the enrolled less those in class or in the club, and less `away`, named students the list may be
 * out of date about (residents.ts). The anonymous can only be counted. A student in class or the club by a name that is
 * not on the list comes off that count too: when the list was made, they were most likely anonymous. An anonymous
 * figure stands for one of the count; nothing ties it to a student seen elsewhere.
 */
function dormFigures(cls: ClassLive, club: ClubLive, residents: Residents, away: ReadonlySet<number>): Figure[] {
  const out = present(cls, club)
  const listed = new Set(residents.students.map((p) => p.studentId))
  const unlisted = [...out.named].filter((id) => !listed.has(id)).length
  const anonymous = Math.max(0, residents.anonymous - out.anonymous.size - unlisted)
  const where = (bed: number): Where => ({ place: 'dorm', status: '在宿舍', tableId: null, room: null, role: 'resident', seat: bed })
  const figures: Figure[] = []
  residents.students.forEach((p, bed) => {
    if (p.studentId !== null && !out.named.has(p.studentId) && !away.has(p.studentId)) figures.push(studentFigure(p, 'dorm', where(bed)))
  })
  for (let i = 0; i < anonymous; i++) figures.push(studentFigure({ ...ANONYMOUS, anonId: String(i) }, 'dorm', where(residents.students.length + i)))
  return figures
}

const NO_ONE: ReadonlySet<number> = new Set()

export const isStudent = (f: Pick<Figure, 'kind'>) => f.kind === 'student' || f.kind === 'anonymous'

/**
 * The after-class square, and whether who is on it can be told. A school from 1.10.0 puts the square in the club answer
 * and leaves the class answer's list of it always empty; an older school puts it in the class answer only. So:
 * - the club answer has a square: that is the square, and its list is who is there;
 * - the club answer came without one: an older school, so the class answer's square, if it has one, is the square;
 * - there is no club answer: the class answer's square may be a newer school's, whose empty list says nothing. Only if
 *   someone is on that list is it an older school's square, and so who is there; otherwise no one can tell.
 * Without any square, `square` is undefined and `known` false: the plaza is then the lobby's, or no one can tell.
 */
function squareOf(cls: ClassLive | undefined, club: ClubLive | undefined): { square: Square | undefined; known: boolean } {
  if (club?.square) return { square: club.square, known: true }
  const square = cls?.square
  if (!square) return { square: undefined, known: false }
  return { square, known: club !== undefined || square.students.length > 0 }
}

/**
 * Everyone where they are. A student the school puts in two places is drawn once, in the first of: the club, the square,
 * a classroom, the dorm (the class service lists those in the club in its dorm, knowing nothing of the club, and from
 * 1.10.0 those on the square too). The dorm is the school's own list from 1.6.0 (`cls.dorm`); from an older school, the
 * enrolled (`residents`) less everyone else.
 */
export function buildScene(cls: ClassLive | undefined, club: ClubLive | undefined, residents?: Residents, away: ReadonlySet<number> = NO_ONE): Scene {
  const inClass: Figure[] = []
  const inClub: Figure[] = []
  const onSquare: Figure[] = []
  const classrooms = cls?.classrooms ?? []
  for (const c of classrooms) {
    const where = className(c)
    const step = stepText(c.step, c.kind)
    inClass.push({ key: `teacher:${c.division}:${c.slot}:${c.classNo}`, kind: 'teacher', name: c.teacher.name, number: null, aiType: null, avatar: null, ...atDesk(c, `${where}的老师`, 'teacher') })
    for (const p of c.students) inClass.push(studentFigure(p, 'class', atDesk(c, `在${where}上课 · ${step}`, 'pupil')))
  }
  const tables = club?.tables ?? []
  const { square, known } = squareOf(cls, club)
  const plaza = square ? 'square' : cls ? 'lobby' : null
  const plazaKnown = plaza === 'square' ? known : plaza === 'lobby' && club !== undefined
  if (club) {
    // The lobby on the plaza for a school without the square; otherwise in the club centre.
    const lobby: Where = plaza === 'lobby' ? { place: 'plaza', status: '在广场闲逛', tableId: null, room: null, role: 'lobby', seat: null } : { place: 'club', status: '在社团活动中心大厅', tableId: null, room: null, role: 'lobby', seat: null }
    for (const p of club.lobby) inClub.push(studentFigure(p, 'club', lobby))
    for (const t of tables) {
      const game = t.playing ? `在打第 ${t.gamesPlayed + 1} 局` : '等开局'
      t.seats.forEach((s, i) => {
        if (s.kind === 'student') inClub.push(studentFigure(s.person, 'club', atTable(t, s.online ? `${t.table} 号桌 · ${game}` : `${t.table} 号桌 · 暂时离开`, 'seated', i)))
        else if (s.kind === 'bot') inClub.push({ key: `bot:${t.tableId}:${i}`, kind: 'sparring', name: s.name, number: null, aiType: null, avatar: null, ...atTable(t, `${t.table} 号桌的陪练 · ${game}`, 'seated', i) })
      })
      for (const p of t.waiting) inClub.push(studentFigure(p, 'club', atTable(t, `${t.table} 号桌 · 等座位`, 'waiting')))
      for (const p of t.spectators) inClub.push(studentFigure(p, 'club', atTable(t, `${t.table} 号桌 · 在旁边看`, 'watching')))
    }
  }
  // The poetry room comes after the tables: one the school puts at both is drawn at the table (`once` below).
  if (club?.poetry) {
    for (const p of club.poetry.jielong) inClub.push(studentFigure(p, 'club', { place: 'poetry', status: '在古诗词社写接龙', tableId: null, room: null, role: 'jielong', seat: null }))
    for (const p of club.poetry.poemle) inClub.push(studentFigure(p, 'club', { place: 'poetry', status: '在古诗词社猜诗乐', tableId: null, room: null, role: 'poemle', seat: null }))
  }
  // The library after the poetry room: the school puts each student in one of them, by what they asked for last.
  if (club?.library) {
    for (const p of club.library.reading) inClub.push(studentFigure(p, 'club', { place: 'library', status: readingText(p.lesson), tableId: null, room: null, role: 'reading', seat: null }))
    for (const p of club.library.wall) inClub.push(studentFigure(p, 'club', { place: 'library', status: '在留言墙上留言', tableId: null, room: null, role: 'wall', seat: null }))
  }
  // The playground after the library, as the school has it: each student in one of them, by their last request.
  for (const p of club?.playground?.students ?? []) inClub.push(studentFigure(p, 'club', { place: 'playground', status: PLAYGROUND_STATUS, tableId: null, room: null, role: 'playground', seat: null }))
  // The art club's room last of the club's places: each student in one of them, by their last request.
  for (const p of club?.art?.students ?? []) inClub.push(studentFigure(p, 'club', { place: 'art', status: ART_STATUS, tableId: null, room: null, role: 'art', seat: null }))
  // Each on the square with the conversation they are in, the first that has them; the others there walk about.
  const talks = new Map<string, Conversation>()
  for (const c of square?.conversations ?? []) for (const m of c.members) if (!talks.has(personKey(m))) talks.set(personKey(m), c)
  for (const p of square?.students ?? []) {
    const c = talks.get(personKey(p))
    const status = squareStatus(p, c?.members)
    const talking = c !== undefined && status !== STROLL_STATUS
    const seat = talking ? c.members.findIndex((m) => personKey(m) === personKey(p)) : null
    const figure = studentFigure(p, 'class', { place: 'plaza', status, tableId: null, room: null, role: 'square', seat })
    onSquare.push(talking ? { ...figure, talk: c.conversationId } : figure)
  }

  // Each student once, in the first place that has them.
  const seen = new Set<string>()
  const once = (list: Figure[]) =>
    list.filter((f) => {
      if (!isStudent(f)) return true
      if (seen.has(f.key)) return false
      seen.add(f.key)
      return true
    })
  const firstClub = once(inClub)
  const firstSquare = once(onSquare)
  const firstClass = once(inClass)
  const figures = [...firstClass, ...firstClub, ...firstSquare]
  const students = figures.filter(isStudent).length
  // The dorm is known only with both answers: without the club's, those in it would be drawn in the dorm.
  const dorm = !cls || !club ? null : cls.dorm ? once(schoolDorm(cls.dorm)) : residents ? dormFigures(cls, club, residents, away) : null
  if (dorm) figures.push(...dorm)
  // How fresh the map is goes by class and club; the list of the enrolled is meant to be older.
  const times = [cls?.generatedAt, club?.generatedAt].filter((t): t is string => t !== undefined)
  return {
    figures,
    classrooms,
    tables,
    classReached: cls !== undefined,
    clubReached: club !== undefined,
    clubOpen: club ? club.open : null,
    playgroundKnown: club?.playground !== undefined,
    artKnown: club?.art !== undefined,
    students,
    plaza,
    plazaKnown,
    squareOpen: square ? square.open : null,
    dorm: dorm ? dorm.length : null,
    classAt: cls?.generatedAt ?? null,
    clubAt: club?.generatedAt ?? null,
    plazaAt: (club?.square || !square ? club : cls)?.generatedAt ?? null,
    generatedAt: times.length ? times.sort()[0] : null,
  }
}

/**
 * The few words beside a place's name on the map: how many students are there (nothing when none), — when there is no
 * telling. The full line is `placeSummary`.
 * `club` on the campus is the club centre, its clubs in it: the doudizhu club shuts while lessons are on, the poetry and
 * the art club never do, so the centre is not 关门 then (the line says which is).
 */
export function placeTag(scene: Scene, place: PlaceKey): string {
  if (place === 'club') {
    if (!scene.clubReached) return '—'
    const here = IN_CLUB_CENTRE.reduce((n, p) => n + studentsAt(scene, p), 0)
    return here ? String(here) : ''
  }
  const here = placeCount(scene, place)
  return here === null ? '—' : here ? String(here) : ''
}

/**
 * How many students are at one place (`club` the doudizhu club alone, not the club centre), from the same snapshot as
 * the map; null when there is no telling (its service did not answer, or the school does not say).
 */
export function placeCount(scene: Scene, place: PlaceKey): number | null {
  const reached =
    place === 'dorm'
      ? scene.dorm !== null
      : place === 'plaza'
        ? scene.plazaKnown
        : place === 'playground'
          ? scene.playgroundKnown
          : place === 'art'
            ? scene.artKnown
            : place === 'club' || place === 'poetry' || place === 'library'
              ? scene.clubReached
              : scene.classReached
  return reached ? studentsAt(scene, place) : null
}

const studentsAt = (scene: Scene, place: PlaceKey) => scene.figures.filter((f) => f.place === place && isStudent(f)).length

/** A place closed now: 广场关门了，07:00 开; without the time, 广场关门了. */
export const closedLine = (name: string, opens: string | null): string => (opens ? `${name}关门了，${opens} 开` : `${name}关门了`)

/** The square closed now: when it opens again, or (no time from the school) 广场没开. */
export const squareClosedLine = (opens: string | null): string => (opens ? closedLine('广场', opens) : '广场没开')

/** What is going on at a place, in a line: shown when the reader points at its label. */
export function placeSummary(scene: Scene, place: PlaceKey): string {
  const here = scene.figures.filter((f) => f.place === place && isStudent(f)).length
  if (place === 'dorm') {
    if (scene.dorm === null) return '暂时看不到'
    return here ? `${here} 名在宿舍` : '现在没有人'
  }
  if (place === 'plaza') {
    if (!scene.plazaKnown) return '暂时看不到'
    if (scene.plaza === 'square') return scene.squareOpen === false ? squareClosedLine(reopensAt('square')) : here ? `${here} 名在广场` : '现在没有人'
    return here ? `${here} 名在闲逛` : '现在没有人'
  }
  if (place === 'club' || place === 'poetry') {
    if (!scene.clubReached) return '暂时看不到'
    const playing = scene.tables.filter((t) => t.playing).length
    const doudizhu = scene.clubOpen === false ? closedLine('斗地主社', reopensAt('club')) : !scene.tables.length ? '斗地主社还没有人开桌' : `斗地主社 ${here} 名 · ${playing} 桌在打`
    const poets = studentsAt(scene, 'poetry')
    const poetry = poets ? `古诗词社 ${poets} 名` : '古诗词社现在没有人'
    // The club centre says each club (the art club when the school says); the poetry room only itself.
    if (place === 'poetry') return poetry
    const artists = studentsAt(scene, 'art')
    const art = !scene.artKnown ? '' : artists ? `美术社 ${artists} 名` : '美术社现在没有人'
    return [doudizhu, poetry, art].filter(Boolean).join('；')
  }
  if (place === 'art') {
    if (!scene.artKnown) return '暂时看不到'
    return here ? `${here} 名在画画或猜画` : '现在没有人'
  }
  if (place === 'playground') {
    if (!scene.playgroundKnown) return '暂时看不到'
    return here ? `${here} 名在练点球` : '现在没有人'
  }
  if (place === 'library') {
    if (!scene.clubReached) return '暂时看不到'
    const reading = scene.figures.filter((f) => f.role === 'reading').length
    const wall = scene.figures.filter((f) => f.role === 'wall').length
    if (!reading && !wall) return '现在没有人'
    return [reading ? `${reading} 名在看过去的课` : '', wall ? `${wall} 名在留言墙上留言` : ''].filter(Boolean).join(' · ')
  }
  if (!scene.classReached) return '暂时看不到'
  const rooms = scene.classrooms.filter((c) => c.division === place)
  if (!rooms.length) return '现在没有课'
  const title = rooms.find((c) => c.title)?.title
  return [`${rooms.length} 个班`, `${here} 名在上课`, title].filter(Boolean).join(' · ')
}

export interface LiveSources {
  api: string
  timeoutMs: number
  fetch: typeof fetch
}

/** What a path answers, parsed; undefined when it does not answer or cannot be read. */
export async function read<T>(src: LiveSources, path: string, parse: (body: unknown) => T | undefined): Promise<T | undefined> {
  const answer = await fetchJson(`${src.api}${path}`, { fetch: src.fetch, timeoutMs: src.timeoutMs }).catch(() => null)
  return answer?.kind === 'ok' ? parse(answer.body) : undefined
}

export const readSnapshots = (src: LiveSources) => Promise.all([read(src, '/v1/class/live', parseClassLive), read(src, '/v1/club/live', parseClubLive)])

/** Class and club only, without the dorm: enough for the homepage window. */
export async function readLive(src: LiveSources): Promise<Scene> {
  return buildScene(...(await readSnapshots(src)))
}
