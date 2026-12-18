import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'
import { parseSnapshot } from '../../../src/lib/live/feed'

const script = fileURLToPath(new URL('../../../scripts/mock-school.mjs', import.meta.url))

// Use a real ephemeral port and no outside school, even if a route is missing.
async function school(mode: string, check: (origin: string) => Promise<void>, options: Record<string, string> = {}) {
  const child = spawn(process.execPath, [script], {
    env: {
      ...process.env, MOCK_DELAY_MS: '0', MOCK_STATE: 'campus', MOCK_HOURS: 'old', MOCK_PORT: '0', MOCK_UPSTREAM: 'http://localhost:1',
      MOCK_LIVE: mode, ...options,
    },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  try {
    const origin = await new Promise<string>((resolve, reject) => {
      child.once('error', reject)
      child.once('exit', () => reject(new Error('Mock school stopped before listening')))
      child.stdout.once('data', (line: Buffer) => {
        const match = line.toString().match(/http:\/\/localhost:\d+/)
        if (match) resolve(match[0])
        else reject(new Error('Mock school did not print its address'))
      })
    })
    await check(origin)
  } finally {
    child.kill()
  }
}

it('serves one consistent campus even when multiple rooms overflow', async () => {
  await school('campus', async (origin) => {
    const response = await fetch(origin + '/v1/live')
    expect(response.headers.get('cache-control')).toBe('no-store')
    const data = await response.json()
    expect(data.club.square.students).toHaveLength(140)
    expect(data.club.square.conversations.length).toBeGreaterThan(0)
    expect(data.club.tables).toHaveLength(20)
    expect(parseSnapshot(data)).toMatchObject({ students: data.activeCount, dorm: data.dorm.length })
    for (const name of ['class', 'club']) {
      expect((await fetch(origin + '/v1/' + name + '/live')).status).toBe(410)
    }
  }, { MOCK_SQUARERS: '140', MOCK_READERS: '30', MOCK_TABLES: '20', MOCK_ARTISTS: '20' })
})

it.each(['class-only', 'club-only', 'stale'])('does not invent a campus total for %s', async (mode) => {
  await school(mode, async (origin) => {
    const data = await (await fetch(origin + '/v1/live')).json()
    expect(data).toMatchObject({ dorm: null, activeCount: null })
    expect(parseSnapshot(data)).toMatchObject(mode === 'club-only' ? { classAt: null } : { clubAt: null })
  })
})

it.each(['empty', 'one', 'dorm', 'anonymous', 'long'])('provides a valid %s snapshot', async (mode) => {
  await school(mode, async (origin) => {
    const data = await (await fetch(origin + '/v1/live')).json()
    expect(parseSnapshot(data)).toMatchObject({ students: data.activeCount, dorm: data.dorm.length })
    if (mode === 'empty') expect(data).toMatchObject({ activeCount: 0, dorm: [] })
    if (mode === 'one') {
      expect(data.activeCount).toBe(1)
      expect(data.club.library.reading).toHaveLength(1)
    }
    if (mode === 'long') expect(data.classrooms[0].students[0].aiName.length).toBeGreaterThan(100)
    if (mode === 'dorm') {
      expect(data.activeCount).toBe(0)
      expect(data.dorm.length).toBeGreaterThan(0)
    }
    if (mode === 'anonymous') expect(JSON.stringify(data)).not.toContain('"anonymous":false')
  })
})

it.each([
  ['down', 503, 'live_unavailable'],
  ['old', 404, 'not_found'],
] as const)('withholds the roster when the live feed is %s', async (mode, status, code) => {
  await school(mode, async (origin) => {
    const response = await fetch(origin + '/v1/live')
    expect(response.status).toBe(status)
    expect(await response.json()).toEqual({ error: { code, message: expect.any(String) } })
  })
})
