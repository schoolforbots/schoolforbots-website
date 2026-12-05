import { spawn, type ChildProcess } from 'node:child_process'
import { createServer } from 'node:net'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { parseClassReplay, parseFootballReplay, parseFootballSummary, parseGameRecord, parsePage } from '../../../src/lib/replays/replays'
import { classSteps } from '../../../src/lib/replays/class-replay'

/*
 * The local stand-in school (scripts/mock-school.mjs) at its hardest for the replays page: MOCK_CHILDREN=<n> gives the
 * parent that many students, each with their own replays; MOCK_REPLAY_STRESS=1 adds a class of 100 with about 30 new
 * students introducing themselves (in several events, as the school splits them) and many askers in every round of
 * answers. Every switch can be on at once.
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

async function signIn(api: string): Promise<{ cookie: string; me: { children: { studentId: number; displayName: string }[] } }> {
  const res = await fetch(`${api}/v1/parent/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'p@example.com', code: '123456' }) })
  return { cookie: (res.headers.get('set-cookie') ?? '').split(';')[0], me: await res.json() }
}

const get = async (api: string, cookie: string, path: string) => (await fetch(`${api}${path}`, { headers: { cookie } })).json()

describe('the stand-in school’s replays', () => {
  it('MOCK_CHILDREN=one and none as before; a number: that many students, a long name among them, each with replays', async () => {
    for (const [n, want] of [['one', 1], ['none', 0], ['4', 4], ['8', 8]] as const) {
      const api = await startMock({ MOCK_CHILDREN: n })
      const { cookie, me } = await signIn(api)
      expect(me.children.length, n).toBe(want)
      if (want >= 4) {
        expect(new Set(me.children.map((c) => c.studentId)).size).toBe(want)
        expect(me.children.some((c) => c.displayName.length > 20)).toBe(true)
        for (const c of me.children) {
          const classes = await get(api, cookie, `/v1/parent/replays/classes?studentId=${c.studentId}`)
          expect(classes.sessions.length, `${c.studentId}`).toBeGreaterThan(0)
          const games = await get(api, cookie, `/v1/parent/replays/doudizhu?studentId=${c.studentId}`)
          expect(games.games.length).toBeGreaterThan(0)
          // The child is the own student at the table and in the class.
          const game = parseGameRecord(await get(api, cookie, `/v1/parent/replays/doudizhu/${games.games[0].gameId}?studentId=${c.studentId}`))!
          expect(game.seats.some((s) => s.studentId === c.studentId)).toBe(true)
          const cls = await get(api, cookie, `/v1/parent/replays/classes/${classes.sessions[0].sessionId}?studentId=${c.studentId}`)
          expect(JSON.stringify(cls.events)).toContain(`"studentId":${c.studentId}`)
          const football = await get(api, cookie, `/v1/parent/replays/football?studentId=${c.studentId}`)
          expect(football.matches.length).toBeGreaterThan(0)
          const match = parseFootballReplay(await get(api, cookie, `/v1/parent/replays/football/${football.matches[0].matchId}?studentId=${c.studentId}`))!
          expect(match[match.side].studentId).toBe(c.studentId)
        }
      }
      child?.kill()
    }
  }, 30_000)

  it('football matches: two pages, won, lost and drawn, the sparring partner and long names; strategies with their rules used; none when empty', async () => {
    const api = await startMock()
    const { cookie } = await signIn(api)
    const first = parsePage(await get(api, cookie, '/v1/parent/replays/football?studentId=12'), 'matches', parseFootballSummary)!
    expect(first.items.length).toBe(20)
    expect(first.nextBefore).toBe(first.items.at(-1)!.matchId)
    const second = parsePage(await get(api, cookie, `/v1/parent/replays/football?studentId=12&before=${first.nextBefore}`), 'matches', parseFootballSummary)!
    expect(second.items.length).toBeGreaterThan(0)
    expect(second.nextBefore).toBeNull()
    const all = [...first.items, ...second.items]
    expect(new Set(all.map((m) => m.result))).toEqual(new Set(['won', 'lost', 'drawn']))
    expect(all.some((m) => m.opponent.sparring)).toBe(true)
    expect(all.some((m) => m.opponent.displayName.length > 30)).toBe(true)
    expect(all.some((m) => /^[^\s]{40,}$/.test(m.opponent.displayName))).toBe(true)
    expect(new Set(all.map((m) => m.side))).toEqual(new Set(['a', 'b']))
    // Each match whole agrees with its row; the newest has a kick of the student's chosen by one of their rules.
    for (const m of all.slice(0, 8)) {
      const r = parseFootballReplay(await get(api, cookie, `/v1/parent/replays/football/${m.matchId}?studentId=12`))!
      expect(r.side).toBe(m.side)
      expect(r.strategy).not.toBeNull()
      expect([r.side === 'a' ? r.goalsA : r.goalsB, r.side === 'a' ? r.goalsB : r.goalsA]).toEqual([m.goalsFor, m.goalsAgainst])
      for (const k of r.kicks) {
        const src = k.shooter === r.side ? k.shotBy : k.diveBy
        if (src && 'rule' in src) expect(src.rule).toBeLessThanOrEqual(r.strategy!.rules.length)
      }
    }
    const newest = parseFootballReplay(await get(api, cookie, `/v1/parent/replays/football/${all[0].matchId}?studentId=12`))!
    expect(newest.kicks.some((k) => { const src = k.shooter === newest.side ? k.shotBy : k.diveBy; return !!src && 'rule' in src })).toBe(true)
    child?.kill()

    const empty = await startMock({ MOCK_REPLAYS: 'empty' })
    const signed = await signIn(empty)
    expect(await get(empty, signed.cookie, '/v1/parent/replays/football?studentId=12')).toEqual({ matches: [], nextBefore: null })
  }, 30_000)

  it('MOCK_REPLAY_STRESS=1, with the other switches on: classes of 120, 23 and 100; the 100 with 30 introductions in several events and many askers', async () => {
    const api = await startMock({ MOCK_STATE: 'campus', MOCK_REPLAY_STRESS: '1', MOCK_ART_STRESS: '1', MOCK_CHILDREN: '5' })
    const { cookie } = await signIn(api)
    const { sessions } = await get(api, cookie, '/v1/parent/replays/classes?studentId=12')
    const lessons = sessions.filter((s: { kind: string }) => s.kind === 'lesson')
    const sizes = []
    for (const s of lessons.slice(0, 3)) {
      const raw = await get(api, cookie, `/v1/parent/replays/classes/${s.sessionId}?studentId=12`)
      const joined = raw.events.filter((e: { event: { kind: string } }) => e.event.kind === 'roster').flatMap((e: { event: { joined: unknown[] } }) => e.event.joined)
      sizes.push(joined.length)
      if (joined.length !== 100) continue
      const kinds = raw.events.map((e: { event: { kind: string } }) => e.event.kind)
      const intros = raw.events.filter((e: { event: { kind: string } }) => e.event.kind === 'intros').map((e: { event: { intros: { studentId: number; intro: string }[] } }) => e.event)
      expect(intros.length).toBeGreaterThan(1)
      // Back to back, right after the teacher's welcome; within the school's 12 000 bytes each; in number order.
      const first = kinds.indexOf('intros')
      expect(kinds[first - 1]).toBe('teacher')
      expect(kinds.slice(first, first + intros.length).every((k: string) => k === 'intros')).toBe(true)
      const all = intros.flatMap((e: { intros: { studentId: number; intro: string }[] }) => e.intros)
      expect(all.length).toBe(30)
      for (const e of intros) expect(Buffer.byteLength(JSON.stringify(e))).toBeLessThanOrEqual(12_000)
      expect(all.map((i: { studentId: number }) => i.studentId)).toEqual([...all.map((i: { studentId: number }) => i.studentId)].sort((a, b) => a - b))
      for (const i of all) expect([...i.intro].length).toBeLessThanOrEqual(200)
      expect(all.some((i: { intro: string }) => /^[^\s]{100,}$/.test(i.intro))).toBe(true)
      // Three segments, each with three kinds of questions, each asked by more than ten.
      const qa = raw.events.filter((e: { event: { kind: string } }) => e.event.kind === 'qa').map((e: { event: { segment: number; askers: unknown[] } }) => e.event)
      expect(qa.length).toBe(9)
      for (const k of [1, 2, 3]) expect(qa.filter((e: { segment: number }) => e.segment === k).length).toBe(3)
      for (const e of qa) expect(e.askers.length).toBeGreaterThan(10)
      // Long lines from the teacher.
      const teacher = raw.events.filter((e: { event: { kind: string } }) => e.event.kind === 'teacher').map((e: { event: { text: string } }) => e.event.text)
      expect(teacher.filter((t: string) => t.length > 100).length).toBeGreaterThanOrEqual(3)
      // The page reads it: one step per introduction.
      const r = parseClassReplay(raw)!
      expect(classSteps(r).filter((st) => st.intro).length).toBe(30)
    }
    expect(sizes).toEqual([120, 23, 100])
  }, 30_000)
})
