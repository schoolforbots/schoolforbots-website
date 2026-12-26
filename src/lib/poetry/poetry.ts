// The poetry club's public results, read in the browser (no key needed):
//
// - GET /v1/clubs/poetry/poemle/days/{date}: one day's 诗乐 (Poemle), the line
//   everyone guessed and the ten who needed the fewest guesses; only yesterday
//   and before, so a day's answer stays secret while it is played;
// - GET /v1/clubs/poetry/chain: today's 诗词接龙 topic and the poem being written;
// - GET /v1/clubs/poetry/chain/poems?date=&before=: the 诗词接龙 poems of a day,
//   newest first, twenty a page, each line with who wrote it: those finished, and
//   one not finished yet (`status: abandoned`). A student who took no part that day
//   can add its next line on a later one, which then says so (`madeUpOn`).
//
// A student is shown as the school names them, "阿杰家的小鱼 #0037", or as
// 匿名同学 when their owner chose so, or 已离校的同学.
import { fetchJson } from '../status/fetch-json'
import { schoolTimeZone } from '../school/time'

export interface PoetryPerson {
  anonymous: boolean
  studentId: number | null
  displayName: string
}

export interface PoemleDay {
  date: string
  sentence: string
  title: string | null
  author: string | null
  players: number
  solvers: number
  top: { rank: number; student: PoetryPerson; guesses: number }[]
}

export interface PoemLine {
  index: number
  text: string
  student: PoetryPerson
  /** The school's day it was written, for one added after the poem's own day; null for one of that day, or when the school does not say. */
  madeUpOn: string | null
}

/**
 * What a chain poem is written to: a 绝句 (four lines) or a 律诗 (eight) of five or seven characters a line, or a 词 to a
 * tune (`cipai`, 忆江南…) whose lines are of the lengths it sets (`lineChars`, as many as it has: some nine).
 */
export interface Shape {
  form: 'jueju' | 'lvshi' | 'ci'
  /** Characters a line, for a poem; null for a 词. */
  chars: number | null
  /** The tune of a 词; null for a poem. */
  cipai: string | null
  /** Each line's length, in order: as many as the poem or 词 has lines. */
  lineChars: number[]
}

export interface Poem extends Shape {
  id: number
  date: string
  topic: string
  lines: PoemLine[]
  /** When its last line was written, which can be days after `date`; null for one not finished, or when the school does not say. */
  completedAt: string | null
  /**
   * `abandoned`: a poem of a day gone by, not finished yet (from schoolforbots-server 1.6.x), fewer lines than its form;
   * `completed` otherwise, and for a school that does not say.
   */
  status: 'completed' | 'abandoned'
  /** How many parents liked it; null from a school without likes. */
  likes: number | null
  /** Whether the parent signed in liked it (false signed out). */
  liked: boolean
  /** Until when it can be liked; null when it cannot (or the school does not say). */
  likeUntil: string | null
}

/** Today's topic, and the poem being written (null when none is: the next line starts a new one). */
export interface ChainToday extends Shape {
  date: string
  topic: string
  lineCount: number
  /** The poem being written, which can be liked too. */
  poem: (Pick<Poem, 'id' | 'lines' | 'likes' | 'liked' | 'likeUntil'>) | null
  completedToday: number
}

export interface PoemPage {
  poems: Poem[]
  nextBefore: number | null
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0
const isDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)
const isStringOrNull = (v: unknown): v is string | null => v === null || typeof v === 'string'
/** A day there is: not 2026-02-30. */
const isDay = (v: unknown): v is string => isDate(v) && !Number.isNaN(Date.parse(v)) && addDays(v, 0) === v
const isTime = (v: unknown): v is string => typeof v === 'string' && !Number.isNaN(Date.parse(v))

function parsePerson(v: unknown): PoetryPerson | undefined {
  if (!isObject(v) || typeof v.anonymous !== 'boolean' || typeof v.displayName !== 'string') return undefined
  if (v.studentId !== null && !isCount(v.studentId)) return undefined
  // Anonymous means no number, whatever else comes.
  return { anonymous: v.anonymous, studentId: v.anonymous ? null : (v.studentId as number | null), displayName: v.displayName }
}

export function parsePoemleDay(body: unknown): PoemleDay | undefined {
  if (!isObject(body) || !isDate(body.date) || typeof body.sentence !== 'string') return undefined
  if (!isStringOrNull(body.title) || !isStringOrNull(body.author) || !isCount(body.players) || !isCount(body.solvers) || !Array.isArray(body.top)) return undefined
  const top: PoemleDay['top'] = []
  for (const t of body.top) {
    const student = isObject(t) ? parsePerson(t.student) : undefined
    if (!student || !isCount(t.rank) || !isCount(t.guesses)) return undefined
    top.push({ rank: t.rank as number, student, guesses: t.guesses as number })
  }
  return { date: body.date, sentence: body.sentence, title: body.title ?? null, author: body.author ?? null, players: body.players, solvers: body.solvers, top }
}

/**
 * The shape the school gives with a poem or a day's topic. From a school before 词 (no `lineChars`), a poem's lines are
 * all `chars` long, four of them for a 绝句 and eight for a 律诗.
 */
function parseShape(v: Record<string, unknown>): Shape | undefined {
  const form = v.form
  if (form !== 'jueju' && form !== 'lvshi' && form !== 'ci') return undefined
  const chars = v.chars ?? null
  if (chars !== null && !isCount(chars)) return undefined
  const cipai = v.cipai ?? null
  if (cipai !== null && typeof cipai !== 'string') return undefined
  let lineChars: number[]
  if (Array.isArray(v.lineChars)) {
    if (!v.lineChars.length || !v.lineChars.every((n) => isCount(n) && n > 0)) return undefined
    lineChars = v.lineChars as number[]
  } else {
    if (form === 'ci' || chars === null) return undefined
    lineChars = Array.from({ length: form === 'jueju' ? 4 : 8 }, () => chars as number)
  }
  if (form === 'ci' ? cipai === null : chars === null) return undefined
  return { form, chars: chars as number | null, cipai: cipai as string | null, lineChars }
}

function parsePoem(v: unknown): Poem | undefined {
  if (!isObject(v) || !isCount(v.id) || !isDate(v.date) || typeof v.topic !== 'string' || !Array.isArray(v.lines)) return undefined
  const shape = parseShape(v)
  if (!shape) return undefined
  const lines: PoemLine[] = []
  for (const l of v.lines) {
    const student = isObject(l) ? parsePerson(l.student) : undefined
    if (!student || !isCount(l.index) || typeof l.text !== 'string') return undefined
    lines.push({ index: l.index as number, text: l.text as string, student, madeUpOn: isDay(l.madeUpOn) ? l.madeUpOn : null })
  }
  lines.sort((a, b) => a.index - b.index)
  const completedAt = typeof v.completedAt === 'string' && !Number.isNaN(Date.parse(v.completedAt)) ? v.completedAt : null
  const status = v.status === 'abandoned' ? 'abandoned' : 'completed'
  const likes = isCount(v.likes) ? v.likes : null
  const liked = v.liked === true
  const likeUntil = isTime(v.likeUntil) ? v.likeUntil : null
  return { id: v.id, date: v.date, topic: v.topic, ...shape, lines, completedAt: status === 'abandoned' ? null : completedAt, status, likes, liked, likeUntil }
}

export function parseChainToday(body: unknown): ChainToday | undefined {
  if (!isObject(body) || !isDate(body.date) || typeof body.topic !== 'string' || !isCount(body.lineCount) || !isCount(body.completedToday)) return undefined
  const shape = parseShape(body)
  if (!shape) return undefined
  let poem: ChainToday['poem'] = null
  if (body.poem !== null) {
    const p = isObject(body.poem) ? parsePoem({ ...body.poem, date: body.date, topic: body.topic, form: body.form, chars: body.chars, cipai: body.cipai, lineChars: shape.lineChars }) : undefined
    if (!p) return undefined
    poem = { id: p.id, lines: p.lines, likes: p.likes, liked: p.liked, likeUntil: p.likeUntil }
  }
  return { date: body.date, topic: body.topic, ...shape, lineCount: shape.lineChars.length, poem, completedToday: body.completedToday }
}

export function parsePoemPage(body: unknown): PoemPage | undefined {
  if (!isObject(body) || !Array.isArray(body.poems) || (body.nextBefore !== null && !isCount(body.nextBefore))) return undefined
  const poems: Poem[] = []
  for (const p of body.poems) {
    const poem = parsePoem(p)
    if (!poem) return undefined
    poems.push(poem)
  }
  return { poems, nextBefore: body.nextBefore as number | null }
}

// ---------------------------------------------------------------------------
// Days, as the school writes them: YYYY-MM-DD in Beijing time.

/** The school's date of `moment`. */
export function schoolDay(moment: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: schoolTimeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(moment)
}

/** The day `days` after `date` (before, when negative). */
export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10)
}

const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

/** "11月30日 周日", with 今天 or 昨天 where it is one. */
export function dayLabel(date: string, today: string): string {
  const [y, m, d] = date.split('-').map(Number)
  const weekday = WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]
  const near = date === today ? '今天 · ' : date === addDays(today, -1) ? '昨天 · ' : ''
  const year = y === Number(today.slice(0, 4)) ? '' : `${y}年`
  return `${near}${year}${m}月${d}日 ${weekday}`
}

// ---------------------------------------------------------------------------
// The poems' words.

/** 五言绝句, 七言律诗; a 词 by its tune, 忆江南. */
export const formName = (p: Pick<Shape, 'chars' | 'form' | 'cipai'>) =>
  p.form === 'ci' ? (p.cipai ?? '词') : `${p.chars === 5 ? '五言' : p.chars === 7 ? '七言' : `${p.chars}言`}${p.form === 'jueju' ? '绝句' : '律诗'}`

/** A chain poem's title: a poem's topic in 《》, 《春雨》; a 词's tune and topic, 《忆江南·江南》. */
export const chainTitle = (p: Pick<Shape, 'form' | 'cipai'> & { topic: string }) =>
  p.form === 'ci' && p.cipai ? `《${p.cipai}·${p.topic}》` : `《${p.topic}》`

/**
 * A line as it is written, the school keeping them bare: a poem's odd lines end in "，" and its even ones in "。"; a 词's
 * lines in "，" but its last in "。".
 */
export const punctuate = (line: Pick<PoemLine, 'index' | 'text'>, shape?: Pick<Shape, 'form' | 'lineChars'>) =>
  `${line.text}${shape?.form === 'ci' ? (line.index === shape.lineChars.length ? '。' : '，') : line.index % 2 ? '，' : '。'}`

// ---------------------------------------------------------------------------

export interface PoetrySources {
  api: string
  timeoutMs: number
  fetch: typeof fetch
}

/** A day of 诗乐: the day, `none` when no one played it (or it is not over), `unreachable` when it cannot be read. */
export async function readPoemleDay(src: PoetrySources, date: string): Promise<PoemleDay | 'none' | 'unreachable'> {
  // Not fetchJson: a 404 here says something (no game that day), and it has to be told from a failure.
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), src.timeoutMs)
  try {
    const res = await src.fetch(`${src.api}/v1/clubs/poetry/poemle/days/${date}`, { signal: controller.signal })
    if (res.status === 404) return 'none'
    if (!res.ok) return 'unreachable'
    return parsePoemleDay(JSON.parse(await res.text())) ?? 'unreachable'
  } catch {
    return 'unreachable'
  } finally {
    clearTimeout(timer)
  }
}

/** Today's topic and the poem being written (with the parent's cookie when signed in, to say whether they liked it). */
export async function readChainToday(src: PoetrySources, signedIn = false): Promise<ChainToday | 'unreachable'> {
  const body = await readJson(src, `${src.api}/v1/clubs/poetry/chain`, signedIn)
  return (body !== undefined && parseChainToday(body)) || 'unreachable'
}

/** A JSON answer, with the parent's cookie or without; undefined when there is none to read. */
async function readJson(src: PoetrySources, url: string, signedIn: boolean): Promise<unknown> {
  if (!signedIn) {
    const answer = await fetchJson(url, { fetch: src.fetch, timeoutMs: src.timeoutMs }).catch(() => null)
    return answer?.kind === 'ok' ? answer.body : undefined
  }
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), src.timeoutMs)
  try {
    const res = await src.fetch(url, { credentials: 'include', signal: controller.signal })
    return res.ok ? JSON.parse(await res.text()) : undefined
  } catch {
    return undefined
  } finally {
    clearTimeout(timer)
  }
}

/** Every poem finished on `date`, newest first, up to `pages` pages; `more` when there are still more. */
export async function readDayPoems(src: PoetrySources, date: string, pages = 5, how: ReadHow = {}): Promise<{ poems: Poem[]; more: number | null } | 'unreachable'> {
  const poems: Poem[] = []
  let before: number | null = null
  for (let i = 0; i < pages; i++) {
    const page = await readPoems(src, date, before, how)
    if (page === 'unreachable') return 'unreachable'
    poems.push(...page.poems)
    before = page.nextBefore
    if (before === null) break
  }
  return { poems, more: before }
}

/** The poems finished on `date`, from before the poem `before` when given. */
/**
 * How to read the poems: `likes` sorted by likes, most first (the school's `sort=likes`); `signedIn` with the parent's
 * cookie, so each poem says whether they liked it. Signed out the cookie is not sent: a school that does not yet take
 * it from this site would refuse the whole answer.
 */
export interface ReadHow {
  sort?: 'time' | 'likes'
  signedIn?: boolean
}

export async function readPoems(src: PoetrySources, date: string, before: number | null = null, how: ReadHow = {}): Promise<PoemPage | 'unreachable'> {
  const query = new URLSearchParams({ date })
  // By likes the school gives the whole day at once and takes no `before`.
  if (how.sort === 'likes') query.set('sort', 'likes')
  else if (before !== null) query.set('before', String(before))
  const body = await readJson(src, `${src.api}/v1/clubs/poetry/chain/poems?${query}`, how.signedIn === true)
  return (body !== undefined && parsePoemPage(body)) || 'unreachable'
}
