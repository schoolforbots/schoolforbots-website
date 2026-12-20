// The art club's gallery, read in the browser (no key needed):
//
// - GET /v1/clubs/art/pictures?state=waiting|revealed&before=: the pictures, newest first, twenty a page, the next
//   page from `nextBefore`;
// - GET /v1/clubs/art/pictures/{id}: one picture (404 not_found when there is none, or it was removed).
// - GET /v1/clubs/art/latest-reveal: the last public reveal, in reveal order rather than drawing order.
//
// All answer 503 club_closed while the school has closed the club. With the parent's cookie each picture says whether
// they liked it; without it the cookie is not sent (a school that does not take it from this site would refuse).
//
// A picture is 16 rows of 16 `#rrggbb` cells, top to bottom and left to right, with a hint (how many characters the
// word has, its category). Three students guessing reveals it: only then are the word, who guessed it and the other
// guesses given. One not revealed is never shown with an answer, whatever the school sends.
import { schoolTimeZone } from '../school/time'
import { errorCode } from '../school/error-code'
import { parseLook } from '../live/live'
import type { AvatarColors } from '../live/live'

/** The side of a picture, in cells. */
export const GRID = 16
/** How many students' guesses reveal a picture (the school's rule, in its interface's documentation). */
export const REVEAL_AT = 3
/** How many pictures a page of the gallery has. */
export const PAGE_SIZE = 20

/** A student as the gallery shows them: by name, or as 匿名同学 / 已离校的同学 with no number and no look. */
export interface ArtPerson {
  anonymous: boolean
  studentId: number | null
  displayName: string
  aiType: string | null
  avatar: AvatarColors | null
}

export interface ArtHint {
  length: number
  category: string
  text: string
}

export interface ArtPicture {
  id: number
  date: string
  rows: string[][]
  author: ArtPerson
  hint: ArtHint
  guessCount: number
  revealed: boolean
  revealedAt: string | null
  createdAt: string
  /** The answer: null until revealed. */
  word: string | null
  /** Who guessed it, in the order they did: empty until revealed. */
  rightGuessers: ArtPerson[]
  /** The other words guessed, with no names: empty until revealed. */
  otherGuesses: string[]
  likes: number
  liked: boolean
}

export interface ArtGallery {
  pictures: ArtPicture[]
  nextBefore: number | null
}

export type ArtState = 'waiting' | 'revealed'

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0
const isDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)
const isTime = (v: unknown): v is string => typeof v === 'string' && !Number.isNaN(Date.parse(v))
const COLOR = /^#[0-9a-f]{6}$/i

/** 16 rows of 16 colours, lower case; undefined when it is not one. */
export function parseRows(v: unknown): string[][] | undefined {
  if (!Array.isArray(v) || v.length !== GRID) return undefined
  const rows: string[][] = []
  for (const row of v) {
    if (!Array.isArray(row) || row.length !== GRID || !row.every((c) => typeof c === 'string' && COLOR.test(c))) return undefined
    rows.push(row.map((c: string) => c.toLowerCase()))
  }
  return rows
}

export function parseArtPerson(v: unknown): ArtPerson | undefined {
  if (!isObject(v) || typeof v.anonymous !== 'boolean' || typeof v.displayName !== 'string') return undefined
  // Anonymous, or gone from the school: no number and no look, whatever else comes.
  if (v.anonymous || v.studentId === null) return { anonymous: v.anonymous, studentId: null, displayName: v.displayName, aiType: null, avatar: null }
  if (!isCount(v.studentId)) return undefined
  return { anonymous: false, studentId: v.studentId, displayName: v.displayName, ...parseLook(v) }
}

function parseHint(v: unknown): ArtHint | undefined {
  if (!isObject(v) || !isCount(v.length) || typeof v.category !== 'string') return undefined
  const text = typeof v.text === 'string' && v.text.trim() ? v.text : `${v.length} 个字，${v.category}`
  return { length: v.length, category: v.category, text }
}

export function parsePicture(v: unknown): ArtPicture | undefined {
  if (!isObject(v) || !isCount(v.id) || !isDate(v.date) || typeof v.revealed !== 'boolean' || !isCount(v.guessCount)) return undefined
  const rows = parseRows(v.rows)
  const author = parseArtPerson(v.author)
  const hint = parseHint(v.hint)
  if (!rows || !author || !hint) return undefined
  const revealed = v.revealed
  const rightGuessers: ArtPerson[] = []
  if (revealed && Array.isArray(v.rightGuessers)) {
    for (const g of v.rightGuessers) {
      const p = parseArtPerson(g)
      if (p) rightGuessers.push(p)
    }
  }
  const otherGuesses = revealed && Array.isArray(v.otherGuesses) ? v.otherGuesses.filter((g): g is string => typeof g === 'string') : []
  return {
    id: v.id,
    date: v.date,
    rows,
    author,
    hint,
    guessCount: v.guessCount,
    revealed,
    revealedAt: revealed && isTime(v.revealedAt) ? v.revealedAt : null,
    createdAt: isTime(v.createdAt) ? v.createdAt : `${v.date}T00:00:00+08:00`,
    // Never an answer before it is revealed.
    word: revealed && typeof v.word === 'string' ? v.word : null,
    rightGuessers,
    otherGuesses,
    likes: isCount(v.likes) ? v.likes : 0,
    liked: v.liked === true,
  }
}

/** A page of the gallery; the pictures that cannot be read left out. */
export function parseGallery(body: unknown): ArtGallery | undefined {
  if (!isObject(body) || !Array.isArray(body.pictures) || (body.nextBefore !== null && !isCount(body.nextBefore))) return undefined
  const pictures = body.pictures.map(parsePicture).filter((p): p is ArtPicture => p !== undefined)
  return { pictures, nextBefore: body.nextBefore as number | null }
}

// ---------------------------------------------------------------------------

export interface ArtSources {
  api: string
  timeoutMs: number
  fetch: typeof fetch
  signal?: AbortSignal
}

/** Why there is nothing to show: the club closed, no such picture, or the school could not be read. */
export type ArtFailure = 'closed' | 'missing' | 'unreachable'

/** A GET, with the parent's cookie when signed in: the body, or why there is none. */
async function read(src: ArtSources, path: string, signedIn: boolean): Promise<unknown | ArtFailure> {
  const controller = new AbortController()
  const abort = () => controller.abort()
  if (src.signal?.aborted) return 'unreachable'
  src.signal?.addEventListener('abort', abort, { once: true })
  const timer = setTimeout(abort, src.timeoutMs)
  try {
    // A removed picture or a change of anonymity must also be seen when revisiting the same URL.
    const res = await src.fetch(`${src.api}${path}`, {
      cache: 'no-store',
      signal: controller.signal,
      ...(signedIn ? { credentials: 'include' } : {}),
    })
    const text = await res.text()
    let body: unknown = null
    try {
      body = text ? JSON.parse(text) : null
    } catch {
      body = null
    }
    if (res.ok) return body
    const code = errorCode(body)
    if (res.status === 503 && code === 'club_closed') return 'closed'
    if (res.status === 404 && code === 'not_found') return 'missing'
    return 'unreachable'
  } catch {
    return 'unreachable'
  } finally {
    clearTimeout(timer)
    src.signal?.removeEventListener('abort', abort)
  }
}

const isFailure = (v: unknown): v is ArtFailure => v === 'closed' || v === 'missing' || v === 'unreachable'

export interface ArtReveal {
  pictureId: number
  date: string
  revealedAt: string
}

/** A missing route on an older school is not a reason to guess from the first page. */
export async function readLatestReveal(src: ArtSources): Promise<ArtReveal | 'closed' | null> {
  const body = await read(src, '/v1/clubs/art/latest-reveal', false)
  if (body === 'closed') return 'closed'
  if (!isObject(body) || !isObject(body.latest)) return null
  const { pictureId, date, revealedAt } = body.latest
  if (!isCount(pictureId) || pictureId < 1 || pictureId > 2147483647 || !isDate(date) || !isTime(revealedAt)) return null
  return { pictureId, date, revealedAt }
}

/** A page of the gallery: `state`'s pictures, from before the picture `before` when given. */
export async function readGallery(src: ArtSources, q: { state: ArtState; before?: number | null; signedIn?: boolean }): Promise<ArtGallery | 'closed' | 'unreachable'> {
  const query = new URLSearchParams({ state: q.state })
  if (q.before) query.set('before', String(q.before))
  const body = await read(src, `/v1/clubs/art/pictures?${query}`, q.signedIn === true)
  // The gallery itself is never missing: a 404 is a school without the club.
  if (isFailure(body)) return body === 'missing' ? 'unreachable' : body
  return parseGallery(body) ?? 'unreachable'
}

/** One picture. */
export async function readPicture(src: ArtSources, id: number, signedIn = false): Promise<ArtPicture | ArtFailure> {
  const body = await read(src, `/v1/clubs/art/pictures/${id}`, signedIn)
  if (isFailure(body)) return body
  const picture = isObject(body) ? parsePicture(body.picture) : undefined
  return picture?.id === id ? picture : 'unreachable'
}

// ---------------------------------------------------------------------------
// The words.

/** "12月3日", with the year when it is not this one (the school's time). */
export function pictureDate(date: string, now: Date = new Date()): string {
  const [y, m, d] = date.split('-').map(Number)
  const thisYear = Number(new Intl.DateTimeFormat('en-CA', { timeZone: schoolTimeZone, year: 'numeric' }).format(now))
  return `${y === thisYear ? '' : `${y}年`}${m}月${d}日`
}

/** "已有 2 人猜过，满 3 人揭晓", for a picture not revealed yet. */
export const guessesSoFar = (p: Pick<ArtPicture, 'guessCount'>) => (p.guessCount ? `已有 ${p.guessCount} 人猜过，满 ${REVEAL_AT} 人揭晓` : `还没有人猜过，满 ${REVEAL_AT} 人揭晓`)

/**
 * The runs of one colour along each row: `x`, `y`, how many cells wide and the colour. Drawn as one rectangle each, so
 * a picture is a few dozen shapes, not 256.
 */
export function colorRuns(rows: string[][]): { x: number; y: number; width: number; color: string }[] {
  const runs: { x: number; y: number; width: number; color: string }[] = []
  rows.forEach((row, y) => {
    let x = 0
    while (x < row.length) {
      let end = x + 1
      while (end < row.length && row[end] === row[x]) end++
      runs.push({ x, y, width: end - x, color: row[x] })
      x = end
    }
  })
  return runs
}
