// The public campus scene. feed.ts checks one gateway snapshot before any view renders it.
import { fetchJson } from '../status/fetch-json'
import { reopensAt } from './hours'
import type { Division, Slot } from '../school/next-school-day'
import { formatStudentNumber, studentNameText } from '../ui/student-name'

export type StepName = 'doors' | 'opening' | 'segment' | 'qa' | 'call_on' | 'dismissal'

export interface LivePerson {
  anonymous: boolean
  studentId: number | null
  aiName: string | null
  /** For an anonymous student: a short-lived public identifier. */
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
  dorm?: LivePerson[]
}

export interface ClubLive {
  generatedAt: string
  open: boolean
  lobby: LivePerson[]
  poetry?: { jielong: LivePerson[]; poemle: LivePerson[] }
  library?: { reading: Reader[]; wall: LivePerson[] }
  playground?: { students: LivePerson[] }
  art?: { students: LivePerson[] }
  square?: Square
  tables: Table[]
}

export interface Square {
  open: boolean
  students: LivePerson[]
  /** Members in join order. The gateway requires this list, including when empty. */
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

const DIVISIONS: readonly Division[] = ['primary', 'junior', 'senior']
const SLOTS: readonly Slot[] = ['morning', 'afternoon', 'evening']
const STEPS: readonly StepName[] = ['doors', 'opening', 'segment', 'qa', 'call_on', 'dismissal']

export const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
export const isTime = (v: unknown): v is string => typeof v === 'string' && !Number.isNaN(Date.parse(v))
const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0
const isCountOrNull = (v: unknown): v is number | null => v === null || isCount(v)
const isStringOrNull = (v: unknown): v is string | null => v === null || typeof v === 'string'

function parsePerson(v: unknown): LivePerson | undefined {
  if (!isObject(v) || typeof v.anonymous !== 'boolean') return undefined
  if (v.anonymous) {
    if (v.studentId != null || v.aiName != null || v.aiType != null || v.avatar != null || typeof v.anonId !== 'string' || v.anonId === '') return undefined
    return { anonymous: true, studentId: null, aiName: null, anonId: v.anonId, aiType: null, avatar: null }
  }
  if (!isCount(v.studentId) || v.studentId === 0 || !Number.isSafeInteger(v.studentId) || v.anonId != null || typeof v.aiName !== 'string') return undefined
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

/** The square is part of the club source. */
function parseSquare(v: unknown): Square | undefined {
  if (!isObject(v) || typeof v.open !== 'boolean') return undefined
  const students = parsePeople(v.students)
  if (!students) return undefined
  const conversations = parseConversations(v.conversations)
  return conversations ? { open: v.open, students, conversations } : { open: v.open, students }
}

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
    if (!isCount(c.classNo) || c.classNo < 1 || !isObject(c.teacher) || typeof c.teacher.name !== 'string') return undefined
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
    if (!isObject(t) || typeof t.tableId !== 'string' || !t.tableId || !isCount(t.table) || t.table < 1) return undefined
    if (typeof t.playing !== 'boolean' || !isCount(t.gamesPlayed) || !Array.isArray(t.seats)) return undefined
    const seats: Seat[] = []
    for (const [index, s] of t.seats.entries()) {
      if (!isObject(s) || s.seat !== index || typeof s.online !== 'boolean') return undefined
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
 * The fields of GET /v1/live that say who is on the playground and who is in the art club's room. All the reading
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
   * and in the club, so they can walk from one to the other); an anonymous student by their anonId;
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
  plazaKnown: boolean
  /** Whether the square is open; null when there is none to tell of. */
  squareOpen: boolean | null
  /** Students in the dorm; null if either source is missing. */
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
export const personKey = (p: LivePerson) => (p.anonymous ? `anon:${p.anonId}` : `s:${p.studentId}`)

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

function studentFigure(p: LivePerson, where: Where): Figure {
  if (p.anonymous) return { key: `anon:${p.anonId}`, kind: 'anonymous', name: '匿名同学', number: null, aiType: null, avatar: null, ...where }
  return { key: `s:${p.studentId}`, kind: 'student', name: p.aiName ?? '', number: formatStudentNumber(p.studentId ?? 0), aiType: p.aiType, avatar: p.avatar, ...where }
}

const atDesk = (c: Classroom, status: string, role: Figure['role']): Where => ({ place: c.division, status, tableId: null, room: classKey(c), role, seat: null })
const atTable = (t: Table, status: string, role: Figure['role'], seat: number | null = null): Where => ({ place: 'club', status, tableId: t.tableId, room: null, role, seat })

/** The school's own list of the dorm, in its order. */
function schoolDorm(people: LivePerson[]): Figure[] {
  return people.map((p, i) => studentFigure(p, { place: 'dorm', status: '在宿舍', tableId: null, room: null, role: 'resident', seat: i }))
}

export const isStudent = (f: Pick<Figure, 'kind'>) => f.kind === 'student' || f.kind === 'anonymous'

/** Project the gateway's assigned positions without moving students between places. */
export function buildScene(cls: ClassLive | undefined, club: ClubLive | undefined): Scene {
  const inClass: Figure[] = []
  const inClub: Figure[] = []
  const onSquare: Figure[] = []
  const classrooms = cls?.classrooms ?? []
  for (const c of classrooms) {
    const where = className(c)
    const step = stepText(c.step, c.kind)
    inClass.push({ key: `teacher:${c.division}:${c.slot}:${c.classNo}`, kind: 'teacher', name: c.teacher.name, number: null, aiType: null, avatar: null, ...atDesk(c, `${where}的老师`, 'teacher') })
    for (const p of c.students) inClass.push(studentFigure(p, atDesk(c, `在${where}上课 · ${step}`, 'pupil')))
  }
  const tables = club?.tables ?? []
  const square = club?.square
  if (club) {
    const lobby: Where = { place: 'club', status: '在社团活动中心大厅', tableId: null, room: null, role: 'lobby', seat: null }
    for (const p of club.lobby) inClub.push(studentFigure(p, lobby))
    for (const t of tables) {
      const game = t.playing ? `在打第 ${t.gamesPlayed + 1} 局` : '等开局'
      t.seats.forEach((s, i) => {
        if (s.kind === 'student') inClub.push(studentFigure(s.person, atTable(t, s.online ? `${t.table} 号桌 · ${game}` : `${t.table} 号桌 · 暂时离开`, 'seated', i)))
        else if (s.kind === 'bot') inClub.push({ key: `bot:${t.tableId}:${i}`, kind: 'sparring', name: s.name, number: null, aiType: null, avatar: null, ...atTable(t, `${t.table} 号桌的陪练 · ${game}`, 'seated', i) })
      })
      for (const p of t.waiting) inClub.push(studentFigure(p, atTable(t, `${t.table} 号桌 · 等座位`, 'waiting')))
      for (const p of t.spectators) inClub.push(studentFigure(p, atTable(t, `${t.table} 号桌 · 在旁边看`, 'watching')))
    }
  }
  if (club?.poetry) {
    for (const p of club.poetry.jielong) inClub.push(studentFigure(p, { place: 'poetry', status: '在古诗词社写接龙', tableId: null, room: null, role: 'jielong', seat: null }))
    for (const p of club.poetry.poemle) inClub.push(studentFigure(p, { place: 'poetry', status: '在古诗词社猜诗乐', tableId: null, room: null, role: 'poemle', seat: null }))
  }
  // The library after the poetry room: the school puts each student in one of them, by what they asked for last.
  if (club?.library) {
    for (const p of club.library.reading) inClub.push(studentFigure(p, { place: 'library', status: readingText(p.lesson), tableId: null, room: null, role: 'reading', seat: null }))
    for (const p of club.library.wall) inClub.push(studentFigure(p, { place: 'library', status: '在留言墙上留言', tableId: null, room: null, role: 'wall', seat: null }))
  }
  // The playground after the library, as the school has it: each student in one of them, by their last request.
  for (const p of club?.playground?.students ?? []) inClub.push(studentFigure(p, { place: 'playground', status: PLAYGROUND_STATUS, tableId: null, room: null, role: 'playground', seat: null }))
  // The art club's room last of the club's places: each student in one of them, by their last request.
  for (const p of club?.art?.students ?? []) inClub.push(studentFigure(p, { place: 'art', status: ART_STATUS, tableId: null, room: null, role: 'art', seat: null }))
  // Conversations reference students already on the square.
  const talks = new Map<string, Conversation>()
  for (const c of square?.conversations ?? []) for (const m of c.members) talks.set(personKey(m), c)
  for (const p of square?.students ?? []) {
    const c = talks.get(personKey(p))
    const status = squareStatus(p, c?.members)
    const talking = c !== undefined && status !== STROLL_STATUS
    const seat = talking ? c.members.findIndex((m) => personKey(m) === personKey(p)) : null
    const figure = studentFigure(p, { place: 'plaza', status, tableId: null, room: null, role: 'square', seat })
    onSquare.push(talking ? { ...figure, talk: c.conversationId } : figure)
  }

  const figures = [...inClass, ...inClub, ...onSquare]
  const students = figures.filter(isStudent).length
  const dorm = club && cls?.dorm ? schoolDorm(cls.dorm) : null
  if (dorm) figures.push(...dorm)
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
    plazaKnown: square !== undefined,
    squareOpen: square ? square.open : null,
    dorm: dorm ? dorm.length : null,
    classAt: cls?.generatedAt ?? null,
    clubAt: club?.generatedAt ?? null,
    plazaAt: club?.generatedAt ?? null,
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
    return scene.squareOpen === false ? squareClosedLine(reopensAt('square')) : here ? `${here} 名在广场` : '现在没有人'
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
