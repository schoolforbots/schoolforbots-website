// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest'
import { parseSnapshot, watchCampus } from '../../../src/lib/live/feed'
import { type Scene, placeCount } from '../../../src/lib/live/live'
import { summarize, STALE_MS } from '../../../src/lib/live/summary'

const start = Date.parse('2026-12-17T02:00:00Z')
const time = (ms = 0) => new Date(start + ms).toISOString()
const pupil = { studentId: 1, anonymous: false, aiName: '小柏', aiType: 'claude', avatar: { background: null, border: null }, anonId: null }
const anon = { studentId: null, anonymous: true, aiName: null, aiType: null, avatar: null, anonId: 'A' }
const ok = (ms = 0) => ({ state: 'ok', sampledAt: time(ms) })
const snapshot = (ms = 0) => ({
  schemaVersion: 1, generatedAt: time(ms), sources: { class: ok(ms - 500), club: ok(ms) },
  activeCount: 2, dorm: [{ ...pupil, studentId: 2 }],
  classrooms: [{ division: 'primary', slot: 'morning', classNo: 1, startsAt: time(-60000), endsAt: time(60000),
    teacher: { name: '老师' }, kind: 'lesson', title: '课', step: { name: 'qa', segment: null, segments: 1 }, students: [pupil] }],
  club: { open: true, lobby: [], tables: [], square: { open: true, students: [anon], conversations: [] },
    poetry: { jielong: [], poemle: [] }, library: { reading: [], wall: [] }, art: { students: [] }, playground: { students: [] } },
})
const partial = { ...snapshot(), sources: { class: ok(), club: { state: 'unavailable', sampledAt: null } },
  club: null, dorm: null, activeCount: null }

it('keeps source times and rejects inconsistent identities, counts, groups and availability', () => {
  const s = snapshot()
  expect(parseSnapshot(s)).toMatchObject({ students: 2, dorm: 1, classAt: time(-500), clubAt: time(), generatedAt: time() })
  expect(summarize(parseSnapshot(partial)!, start)).toMatchObject({ state: 'partial', total: null })
  for (const bad of [
    { club: { ...s.club, tables: [{ tableId: 'table', table: 1, playing: true, gamesPlayed: 1,
      seats: [{ seat: 2, online: false, player: null }], waiting: [], spectators: [] }] } },
    { schemaVersion: 2 }, { generatedAt: 'invalid' }, { sources: {} }, { activeCount: 1 }, { dorm: null },
    { dorm: [pupil] }, { dorm: [anon] }, { dorm: [{ ...anon, aiName: 'private' }] },
    { club: { ...s.club, lobby: [pupil] } }, { club: { ...s.club, poetry: undefined } },
    { club: { ...s.club, square: { ...s.club.square, conversations: [{ conversationId: 'a', members: [pupil] }] } } },
    { sources: partial.sources }, { classrooms: null }, { club: null },
  ]) expect(parseSnapshot({ ...s, ...bad })).toBeUndefined()
  expect(parseSnapshot({ ...partial, activeCount: 0 })).toBeUndefined()
})

afterEach(() => { vi.useRealTimers() })

function reader(answers: unknown[], every = 5000) {
  vi.useFakeTimers()
  vi.setSystemTime(start)
  const scenes: Scene[] = []
  const fetch = vi.fn(async (_url: RequestInfo | URL) => answers.length ? Response.json(answers.shift()) : new Promise<Response>(() => {}))
  const stop = watchCampus({ api: 'https://example.test', fetch, timeoutMs: 5000 }, every, scene => scenes.push(scene))
  return { scenes, fetch, stop }
}

it('reads once per round, drops repeats, withdraws a regressing source and clears identities on failure', async () => {
  const { scenes, fetch, stop } = reader([snapshot(), snapshot(), { ...snapshot(10000), sources: { class: ok(-800), club: ok(10000) } }, null, snapshot(20000)])
  try {
    await vi.advanceTimersByTimeAsync(5000)
    expect(fetch.mock.calls.map(call => call[0])).toEqual(Array(2).fill('https://example.test/v1/live'))
    expect(scenes).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(5000)
    expect(placeCount(scenes.at(-1)!, 'primary')).toBeNull()
    expect(scenes.at(-1)).toMatchObject({ dorm: null, clubReached: true })
    await vi.advanceTimersByTimeAsync(5000)
    expect(scenes.at(-1)?.figures).toEqual([])
    await vi.advanceTimersByTimeAsync(5000)
    expect(scenes.at(-1)).toMatchObject({ dorm: 1, students: 2 })
  } finally { stop() }
})

it('expires each side even while the next homepage request is pending', async () => {
  const { scenes, stop } = reader([snapshot()], 30000)
  try {
    await vi.advanceTimersByTimeAsync(STALE_MS - 499)
    expect(scenes.at(-1)).toMatchObject({ classReached: false, clubReached: true, dorm: null })
    expect(scenes.at(-1)?.figures.map(f => f.kind)).toEqual(['anonymous'])
    await vi.advanceTimersByTimeAsync(500)
    expect(scenes.at(-1)?.figures).toEqual([])
    expect(summarize(scenes.at(-1)!, Date.now()).state).toBe('stale')
  } finally { stop() }
})

it('recovers from a future clock and ignores older rounds without rolling back the map', async () => {
  const { scenes, stop } = reader([snapshot(90000), snapshot(5000), snapshot(0), partial, snapshot(20000)])
  try {
    await vi.advanceTimersByTimeAsync(1)
    expect(scenes.at(-1)?.figures).toEqual([])
    await vi.advanceTimersByTimeAsync(5000)
    expect(scenes.at(-1)?.generatedAt).toBe(time(5000))
    await vi.advanceTimersByTimeAsync(10000)
    expect(scenes.at(-1)?.generatedAt).toBe(time(5000))
    await vi.advanceTimersByTimeAsync(5000)
    expect(scenes.at(-1)?.generatedAt).toBe(time(20000))
  } finally { stop() }
})

it('refreshes immediately when the tab returns and stops polling on cleanup', async () => {
  const { fetch, scenes, stop } = reader([partial, snapshot(800)], 30000)
  try {
    await vi.advanceTimersByTimeAsync(800)
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.advanceTimersByTimeAsync(1)
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(scenes.at(-1)?.dorm).toBe(1)
  } finally { stop() }
  document.dispatchEvent(new Event('visibilitychange'))
  await vi.advanceTimersByTimeAsync(60000)
  expect(fetch).toHaveBeenCalledTimes(2)
})

it('does not revive a withdrawn identity after an outage, even with an equivalent timestamp', async () => {
  const next = snapshot(15000)
  const newer = {
    ...next, activeCount: 1, classrooms: [{ ...next.classrooms[0], students: [anon] }],
    club: { ...next.club, square: { ...next.club.square, students: [] } }, dorm: [],
  }
  const cached = { ...snapshot(), generatedAt: time().replace('.000Z', 'Z') }
  const { scenes, stop } = reader([snapshot(), {}, cached, newer])
  try {
    await vi.advanceTimersByTimeAsync(10001)
    expect(scenes.at(-1)).toMatchObject({ figures: [], dorm: null })
    await vi.advanceTimersByTimeAsync(5000)
    expect(scenes.at(-1)?.figures.filter(f => f.role === 'pupil').map(f => f.kind)).toEqual(['anonymous'])
    expect(JSON.stringify(scenes.at(-1)?.classrooms)).not.toContain('小柏')
  } finally { stop() }
})
