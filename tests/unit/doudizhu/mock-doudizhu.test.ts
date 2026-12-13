import { spawn, type ChildProcess } from 'node:child_process'
import { createServer } from 'node:net'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { parseLeaderboard, parseStudentWeek, type Leaderboard, type StudentWeek, type WeekGame } from '../../../src/lib/doudizhu/doudizhu'

/*
 * The local stand-in school (scripts/mock-school.mjs) for the doudizhu club's leaderboard: every case the page has to
 * show, in the shapes the page reads; MOCK_DOUDIZHU=down / limited / none for the failures.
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
  const proc = spawn(process.execPath, [SCRIPT], { env: { ...process.env, ...env, MOCK_PORT: String(port) }, stdio: ['ignore', 'pipe', 'inherit'] })
  child = proc
  await new Promise<void>((resolve, reject) => {
    proc.stdout!.on('data', (d: Buffer) => d.toString().includes('mock school') && resolve())
    proc.once('exit', () => reject(new Error('the mock school stopped')))
  })
  return `http://localhost:${port}`
}

const PATH = '/v1/clubs/doudizhu/leaderboard'

describe('the stand-in school’s doudizhu leaderboard', () => {
  it('has every case the page shows', async () => {
    const api = await startMock()
    const read = async (q = ''): Promise<Leaderboard> => parseLeaderboard(await (await fetch(`${api}${PATH}${q}`)).json())!
    const now = await read()
    expect(now.weeks).toHaveLength(4)
    expect(now.weekStartsOn).toBe(now.weeks[0])
    // Ties past the tenth place: 20 listed, more not.
    expect(now.entries).toHaveLength(20)
    expect(now.entries.every((e) => e.rank <= 10)).toBe(true)
    expect(now.moreTied).toBeGreaterThan(0)
    expect(now.entries.some((e) => e.student.anonymous && e.student.displayName === '匿名同学')).toBe(true)
    // Each week as the school answers it; one empty.
    const weeks = await Promise.all(now.weeks.map((w) => read(`?week=${w}`)))
    expect(weeks.map((b) => b.weekStartsOn)).toEqual(now.weeks)
    expect(weeks.some((b) => b.entries.length === 0)).toBe(true)
    expect((await fetch(`${api}${PATH}?week=2020-01-06`)).status).toBe(400)

    // A student with more than a page of games, read to the end; opponents anonymous and gone among them.
    const top = now.entries.find((e) => e.games > 20)!
    const games: WeekGame[] = []
    let before: number | null = null
    do {
      const q: URLSearchParams = new URLSearchParams({ week: now.weekStartsOn, ...(before === null ? {} : { before: String(before) }) })
      const p: StudentWeek = parseStudentWeek(await (await fetch(`${api}${PATH}/students/${top.student.studentId}/games?${q}`)).json())!
      expect(p.games.length).toBeLessThanOrEqual(20)
      games.push(...p.games)
      before = p.nextBefore
    } while (before !== null)
    // More than a page; fewer than the board counts, the games with no landlord not listed.
    expect(games.length).toBeGreaterThan(20)
    expect(games.length).toBeLessThan(top.games)
    expect(new Set(games.map((g) => g.gameId)).size).toBe(games.length)
    const opponents = games.flatMap((g) => g.opponents.map((o) => o.displayName))
    expect(opponents).toContain('匿名同学')
    expect(opponents).toContain('已离校的同学')

    // Not on the board: 404.
    expect((await fetch(`${api}${PATH}/students/1/games?week=${now.weekStartsOn}`)).status).toBe(404)
  })

  it.each([
    ['down', 503, 'internal_error'],
    ['limited', 429, 'rate_limited'],
    ['none', 404, 'not_found'],
  ])('MOCK_DOUDIZHU=%s answers %i %s', async (mode, status, code) => {
    const api = await startMock({ MOCK_DOUDIZHU: mode })
    const res = await fetch(`${api}${PATH}`)
    expect(res.status).toBe(status)
    expect((await res.json()).error.code).toBe(code)
  })
})
