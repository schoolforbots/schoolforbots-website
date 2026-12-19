import { afterEach, describe, expect, it, vi } from 'vitest'
import { colorRuns, guessesSoFar, parseGallery, parsePicture, parseRows, pictureDate, readGallery, readPicture } from '../../../src/lib/art/art'
import { anon, fish, revealed, rows, waiting } from './fixtures'

describe('reading a picture', () => {
  it('takes 16 rows of 16 colours, lower case, and nothing else', () => {
    const r = parseRows(rows)!
    expect(r).toHaveLength(16)
    expect(r.every((row) => row.length === 16)).toBe(true)
    expect(r[0][0]).toBe('#1d4ed8')
    expect(parseRows(rows.slice(1))).toBeUndefined()
    expect(parseRows(rows.map((row, y) => (y === 3 ? row.slice(1) : row)))).toBeUndefined()
    expect(parseRows(rows.map((row, y) => (y === 3 ? ['red', ...row.slice(1)] : row)))).toBeUndefined()
  })

  it('a revealed picture: the answer, who guessed it in order, the other words', () => {
    const p = parsePicture(revealed)!
    expect(p).toMatchObject({ id: 11, revealed: true, word: '樱桃', otherGuesses: ['番茄', '红球'], likes: 7, liked: true })
    expect(p.rightGuessers.map((g) => g.displayName)).toEqual(['已离校的同学', '阿杰家的小鱼 #0037'])
    expect(p.author).toEqual({ anonymous: false, studentId: 37, displayName: '阿杰家的小鱼 #0037', aiType: 'claude', avatar: { background: 'pink', border: 'white' } })
  })

  it('never an answer before it is revealed, whatever the school sends', () => {
    const p = parsePicture(waiting)!
    expect(p.revealed).toBe(false)
    expect(p.word).toBeNull()
    expect(p.rightGuessers).toEqual([])
    expect(p.otherGuesses).toEqual([])
    expect(JSON.stringify(p)).not.toContain('苹果')
  })

  it('an anonymous student: no number and no look, whatever comes', () => {
    expect(parsePicture({ ...waiting, author: { ...anon, studentId: 5, aiType: 'claude', avatar: { background: 'pink', border: null } } })!.author).toEqual(anon)
    // A named one with a look the page does not know is drawn in the default; no hint text: made from its parts.
    const p = parsePicture({ ...revealed, author: { ...fish, avatar: 'x' }, hint: { length: 3, category: '一种动物', text: '' }, liked: null })!
    expect(p.author.avatar).toBeNull()
    expect(p.hint.text).toBe('3 个字，一种动物')
    expect(p.liked).toBe(false)
  })

  it('a page: the pictures that cannot be read left out, and where the next one starts', () => {
    const page = parseGallery({ pictures: [waiting, { ...revealed, rows: [] }, revealed], nextBefore: 11 })!
    expect(page.pictures.map((p) => p.id)).toEqual([12, 11])
    expect(page.nextBefore).toBe(11)
    expect(parseGallery({ pictures: [] })).toBeUndefined()
  })
})

describe('the words', () => {
  it('the date, with the year only when it is another', () => {
    const now = new Date('2026-12-05T04:00:00Z')
    expect(pictureDate('2026-12-03', now)).toBe('12月3日')
    expect(pictureDate('2025-12-31', now)).toBe('2025年12月31日')
  })

  it('how many have guessed, and that three reveal it', () => {
    expect(guessesSoFar({ guessCount: 2 })).toBe('已有 2 人猜过，满 3 人揭晓')
    expect(guessesSoFar({ guessCount: 0 })).toBe('还没有人猜过，满 3 人揭晓')
  })

  it('each row as runs of one colour, covering every cell once', () => {
    const r = parseRows(rows)!
    const runs = colorRuns(r)
    expect(runs.filter((run) => run.y === 0)).toEqual([
      { x: 0, y: 0, width: 1, color: '#1d4ed8' },
      { x: 1, y: 0, width: 15, color: '#ffffff' },
    ])
    expect(runs.filter((run) => run.y === 5)).toEqual([
      { x: 0, y: 5, width: 4, color: '#ffffff' },
      { x: 4, y: 5, width: 8, color: '#d63a2f' },
      { x: 12, y: 5, width: 4, color: '#ffffff' },
    ])
    expect(runs.reduce((n, run) => n + run.width, 0)).toBe(256)
  })
})

describe('asking the school', () => {
  afterEach(() => vi.unstubAllGlobals())
  const src = (status: number, body: unknown, seen: { url?: string; init?: RequestInit } = {}) => ({
    api: 'https://api.test',
    timeoutMs: 1000,
    fetch: (async (url: RequestInfo | URL, init?: RequestInit) => {
      seen.url = String(url)
      seen.init = init
      return new Response(JSON.stringify(body), { status })
    }) as typeof fetch,
  })
  const failure = (code: string) => ({ error: { code, message: '' } })

  it('a page of one kind, from before a picture; the cookie only when signed in', async () => {
    const seen: { url?: string; init?: RequestInit } = {}
    const page = await readGallery(src(200, { pictures: [revealed], nextBefore: null }, seen), { state: 'revealed', before: 30 })
    expect(seen.url).toBe('https://api.test/v1/clubs/art/pictures?state=revealed&before=30')
    expect(seen.init?.credentials).toBeUndefined()
    expect(seen.init?.cache).toBe('no-store')
    expect(typeof page === 'object' && page.pictures[0].word).toBe('樱桃')
    await readGallery(src(200, { pictures: [], nextBefore: null }, seen), { state: 'waiting', signedIn: true })
    expect(seen.url).toBe('https://api.test/v1/clubs/art/pictures?state=waiting')
    expect(seen.init?.credentials).toBe('include')
  })

  it('closed (503 club_closed), not there (404 not_found), and the rest unreachable', async () => {
    expect(await readGallery(src(503, failure('club_closed')), { state: 'waiting' })).toBe('closed')
    expect(await readGallery(src(503, failure('maintenance')), { state: 'waiting' })).toBe('unreachable')
    expect(await readGallery(src(404, failure('not_found')), { state: 'waiting' })).toBe('unreachable')
    expect(await readGallery(src(200, { nope: 1 }), { state: 'waiting' })).toBe('unreachable')
    expect(await readPicture(src(404, failure('not_found')), 5)).toBe('missing')
    expect(await readPicture(src(200, { picture: waiting }), 5)).toBe('unreachable')
    expect(await readPicture(src(503, failure('club_closed')), 5)).toBe('closed')
    // The older way of writing the code is still read.
    expect(await readPicture(src(503, { error: 'club_closed' }), 5)).toBe('closed')
    expect(await readPicture(src(500, failure('internal_error')), 5)).toBe('unreachable')
    const down = { api: 'https://api.test', timeoutMs: 1000, fetch: (async () => Promise.reject(new TypeError('network'))) as typeof fetch }
    expect(await readPicture(down, 5)).toBe('unreachable')
    const one = await readPicture(src(200, { picture: waiting }), 12)
    expect(typeof one === 'object' && one.word).toBeNull()
  })
})
