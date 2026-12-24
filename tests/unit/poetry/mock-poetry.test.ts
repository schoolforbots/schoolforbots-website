import { spawn, type ChildProcess } from 'node:child_process'
import { createServer } from 'node:net'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { addDays, parseChainToday, parsePoemPage, schoolDay, type Poem } from '../../../src/lib/poetry/poetry'

/*
 * The local stand-in school (scripts/mock-school.mjs) has poems of days gone by that were added to later, some finished
 * by it, over the new year too, and refuses a like past `likeUntil`, as the school does.
 */
const SCRIPT = fileURLToPath(new URL('../../../scripts/mock-school.mjs', import.meta.url))

const freePort = () =>
  new Promise<number>((resolve, reject) => {
    const s = createServer()
    s.once('error', reject)
    s.listen(0, () => {
      const { port } = s.address() as { port: number }
      s.close(() => resolve(port))
    })
  })

let child: ChildProcess | null = null
afterEach(() => {
  child?.kill()
  child = null
})

async function startMock(env: Record<string, string> = {}): Promise<string> {
  const port = await freePort()
  const proc = spawn(process.execPath, [SCRIPT], { env: { ...process.env, MOCK_UPSTREAM: 'http://127.0.0.1:9', ...env, MOCK_PORT: String(port) }, stdio: ['ignore', 'pipe', 'inherit'] })
  child = proc
  await new Promise<void>((resolve, reject) => {
    proc.stdout!.on('data', (d: Buffer) => d.toString().includes('mock school') && resolve())
    proc.once('exit', () => reject(new Error('the mock school stopped')))
  })
  return `http://localhost:${port}`
}

const today = schoolDay(new Date())
const dayPoems = async (api: string, date: string): Promise<Poem[]> => {
  const page = parsePoemPage(await (await fetch(`${api}/v1/clubs/poetry/chain/poems?date=${date}&sort=likes`)).json())
  if (!page) throw new Error(`${date} cannot be read`)
  return page.poems
}
/** The days before today that have a poem like this, within `back` days. */
async function find(api: string, back: number, like: (p: Poem) => boolean): Promise<Poem[]> {
  const days = await Promise.all(Array.from({ length: back }, (_, i) => dayPoems(api, addDays(today, -1 - i))))
  return days.flat().filter(like)
}
const added = (p: Poem) => p.lines.some((l) => l.madeUpOn !== null)
const dayOf = (at: string) => schoolDay(new Date(at))

describe('the poems of the mock school', () => {
  it('has half poems, ones added to and ones finished on a later day; likes run from the day a poem was finished', async () => {
    const api = await startMock()
    const all = await find(api, 12, () => true)
    expect(new Set(all.map((p) => p.id)).size).toBe(all.length)
    const half = all.filter((p) => p.status === 'abandoned')
    expect(half.some(added) && half.some((p) => !added(p))).toBe(true)
    const later = all.filter((p) => p.completedAt !== null && dayOf(p.completedAt) !== p.date)
    expect(later.length).toBeGreaterThan(0)
    expect(later.every((p) => added(p) && p.lines.length === p.lineChars.length)).toBe(true)
    for (const p of all) expect(dayOf(p.likeUntil!), String(p.id)).toBe(addDays(p.completedAt ? dayOf(p.completedAt) : p.date, 3))
    // Over the new year: begun in December, added to in January.
    const year = Number(today.slice(0, 4))
    const december = (await Promise.all(['28', '29', '30', '31'].map((d) => dayPoems(api, `${year - 1}-12-${d}`)))).flat()
    expect(december.some((p) => p.lines.some((l) => l.madeUpOn?.startsWith(`${year}-01`)))).toBe(true)
  })

  it('takes a like until likeUntil, once for a parent, and refuses it after (409 like_closed)', async () => {
    const api = await startMock()
    const signIn = await fetch(`${api}/v1/parent/login`, { method: 'POST', body: JSON.stringify({ email: 'a@example.com', code: '123456' }) })
    const cookie = signIn.headers.get('set-cookie')!.split(';')[0]
    const like = async (id: number, method = 'PUT') => {
      const res = await fetch(`${api}/v1/clubs/poetry/chain/poems/${id}/like`, { method, headers: { cookie } })
      return { status: res.status, body: await res.json() }
    }
    // Finished later: still open after the three days from its own day are over.
    const now = Date.now()
    const [open] = await find(api, 5, (p) => p.completedAt !== null && dayOf(p.completedAt) !== p.date && Date.parse(p.likeUntil!) > now)
    const first = await like(open.id)
    expect(first).toEqual({ status: 200, body: { likes: open.likes! + 1, liked: true } })
    expect(await like(open.id)).toEqual(first)
    expect(await like(open.id, 'DELETE')).toEqual({ status: 200, body: { likes: open.likes, liked: false } })
    const [closed] = await dayPoems(api, addDays(today, -20))
    for (const method of ['PUT', 'DELETE']) expect(await like(closed.id, method)).toMatchObject({ status: 409, body: { error: { code: 'like_closed', likeUntil: closed.likeUntil } } })
    // No poem of that day has this number.
    expect((await like(open.id + 2)).status).toBe(404)
    // Today's, being written.
    const writing = parseChainToday(await (await fetch(`${api}/v1/clubs/poetry/chain`)).json())!
    expect((await like(writing.poem!.id)).status).toBe(200)
  })

  it('as a school from before that: no such field, every half poem as its day left it', async () => {
    const api = await startMock({ MOCK_POETRY: 'old' })
    expect(await (await fetch(`${api}/v1/clubs/poetry/chain/poems?date=${addDays(today, -4)}`)).text()).not.toContain('madeUpOn')
    const all = await find(api, 8, () => true)
    expect(all.some(added)).toBe(false)
    expect(all.filter((p) => p.status === 'abandoned')).toHaveLength(8)
  })
})
