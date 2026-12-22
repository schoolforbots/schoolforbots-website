import { describe, expect, it } from 'vitest'
import { createObserver, scenarios } from '../../../scripts/mock-observer.mjs'
import { current, environment, frame, refusal, restored, type Episode } from '../../../src/lib/observer/protocol'

type Json = Record<string, any>
const campus = (): Json => ({
  schemaVersion: 2,
  serverNow: 1799978400400,
  sampledAt: 1799978400000,
  validUntil: 1799978405000,
  state: 'active',
  sources: { class: { state: 'ok', sampledAt: 1799978400100 }, club: { state: 'ok', sampledAt: 1799978400000 } },
  places: [
    { place: 'classroom', count: 8 },
    { place: 'square', count: 3 },
    { place: 'library', count: 1 },
  ],
  calendar: { phase: 'day', reason: 'in_session', nextSchoolDay: '2027-01-15' },
  activities: [
    { place: 'classroom', division: 'primary', kind: 'lesson', count: 8 },
    { place: 'square', division: null, kind: 'conversation', count: 2 },
  ],
})
const identity = { episodeId: '3f1c9a52-7d0e-4c0b-9a57-0d2f6b7e1a10', revision: 'b7a2d9e4-1c35-4f6a-8e21-5c9d0a7b3f42' }
const group = (groupId: string, at: number) => ({
  groupId,
  startMs: at,
  endMs: at + 13000,
  segments: [
    { phase: 'look', startMs: at, endMs: at + 3000 },
    { phase: 'question', startMs: at + 3000, endMs: at + 9000 },
    { phase: 'reveal', startMs: at + 9000, endMs: at + 13000 },
  ],
})
const program = (): Json => ({
  schemaVersion: 2,
  status: 'ready',
  serverNow: 1800030600000,
  ...identity,
  access: 'e2c84f10-96ab-4d73-b1f8-7a6530cd92be',
  windowEndsAt: 1800030780000,
  durationMs: 26000,
  groups: [group('5d9e7b31-42f0-4a8c-9c16-e8b3f7a0d254', 0), group('91b6c0de-0f57-4e29-a3d4-26c8e1f5b970', 13000)],
})
const reveal = (): Json => ({
  schemaVersion: 2,
  ...identity,
  serverNow: 1800030609100,
  validUntil: 1800030611100,
  renewAfterMs: 1000,
  groupId: '5d9e7b31-42f0-4a8c-9c16-e8b3f7a0d254',
  phase: 'reveal',
  startMs: 9000,
  endMs: 13000,
  atMs: 9000,
  createdOn: '2027-01-12',
  eventAt: 1799928000000,
  rows: Array.from({ length: 16 }, () => Array(16).fill('#ffffff')),
  caption: '答案揭晓',
  answer: '苹果',
})
const refused = (): Json => ({ error: { code: 'CONTENT_UNAVAILABLE', startMs: 0, endMs: 13000, nextMs: 13000 } })
const changed = (make: () => Json, change: (x: Json) => void) => {
  const x = make()
  change(x)
  return x
}
type Bad = [string, (x: Json) => void]

describe('the campus now', () => {
  it('reads the documented answer, and says which source is missing', () => {
    expect(environment(campus())).toMatchObject({ sources: { class: true, club: true }, activities: [{ count: 8 }, { count: 2 }] })
    const partial = changed(campus, (x) => {
      x.state = 'partial'
      x.sources.class = { state: 'unavailable', sampledAt: null }
      x.places.shift()
      x.activities.shift()
    })
    expect(environment(partial)).toMatchObject({ sources: { class: false, club: true } })
  })

  it('takes an answer without any source for nothing known, never for a quiet campus', () => {
    const none = { state: 'unavailable', sampledAt: null }
    const down = changed(campus, (x) => {
      Object.assign(x, { state: 'down', sampledAt: null, validUntil: x.serverNow, places: [], activities: [] })
      x.sources = { class: none, club: none }
    })
    expect(environment(down)).toBe('down')
    expect(environment({ ...down, state: 'quiet' })).toBeNull()
  })

  it.each<Bad>([
    ['a longer life than 5 seconds', (x) => (x.validUntil += 1)],
    ['an extra field', (x) => (x.students = [])],
    ['a name on an activity', (x) => (x.activities[0].names = ['x'])],
    ['format 1', (x) => (x.schemaVersion = 1)],
    ['an unknown reason', (x) => (x.calendar.reason = 'asleep')],
    ['a day that does not exist', (x) => (x.calendar.nextSchoolDay = '2027-02-30')],
    ['one person in conversation', (x) => (x.activities[1].count = 1)],
    ['a lesson on the square', (x) => (x.activities[1].kind = 'lesson')],
    ['the same activity twice', (x) => (x.activities[1] = x.activities[0])],
    ['an activity from a source that is out', (x) => (x.sources.class = { state: 'stale', sampledAt: 1799978400000 })],
  ])('refuses %s', (_, change) => expect(environment(changed(campus, change))).toBeNull())
})

describe('the guessing program', () => {
  const e = current(program()) as Episode
  const [first, second] = e.groups

  it('reads the documented answers', () => {
    expect(e.groups).toHaveLength(2)
    expect(current({ schemaVersion: 2, status: 'no_program', reason: 'no_eligible_material', serverNow: 1 })).toBe('empty')
    expect(frame(reveal(), e, first, first.segments[2])).toBe(true)
    expect(refusal(refused(), e, first)).toEqual({ nextMs: 13000 })
  })

  it('restores the same program with a gap, or with nothing left, but no other one', () => {
    const again = changed(program, (x) => {
      delete x.access
      x.groups.shift()
    })
    expect(restored(again, e)?.groups.map((g) => g.startMs)).toEqual([13000])
    expect(restored({ ...again, groups: [] }, e)?.groups).toEqual([])
    expect(restored({ ...again, windowEndsAt: again.windowEndsAt + 1 }, e)).toBeNull()
    expect(restored({ ...again, groups: [group(identity.revision, 13000)] }, e)).toBeNull()
    expect(restored(program(), e)).toBeNull()
  })

  it.each<Bad>([
    ['no drawing', (x) => (x.groups = [])],
    ['overlapping drawings', (x) => (x.groups[1] = group(x.groups[1].groupId, 12000))],
    ['parts out of order', (x) => x.groups[0].segments.reverse()],
    ['a missing part', (x) => x.groups[0].segments.pop()],
    ['an extra field', (x) => (x.kind = 'guess')],
  ])('refuses a program with %s', (_, change) => expect(current(changed(program, change))).toBeNull())

  it.each<Bad>([
    ['an extra field', (x) => (x.author = 'x')],
    ['no answer', (x) => delete x.answer],
    ['a permission over 2 seconds', (x) => (x.validUntil += 1)],
    ['another drawing', (x) => (x.groupId = second.groupId)],
    ['another position', (x) => (x.atMs = 9001)],
    ['a broken picture', (x) => x.rows.pop()],
  ])('refuses a frame with %s', (_, change) => {
    expect(frame(changed(reveal, change), e, first, first.segments[2])).toBe(false)
  })

  it('refuses an answer sent along before the reveal', () => {
    const early = changed(reveal, (x) => Object.assign(x, { phase: 'question', startMs: 3000, endMs: 9000, atMs: 3000 }))
    expect(frame(early, e, first, first.segments[1])).toBe(false)
    delete early.answer
    expect(frame(early, e, first, first.segments[1])).toBe(true)
  })

  it('refuses a withdrawal without its bounds or with an impossible next drawing', () => {
    const { startMs, endMs, ...bare } = refused().error
    expect(refusal({ error: bare }, e, first)).toBeNull()
    for (const nextMs of [0, 9000, 26000]) {
      expect(refusal({ error: { ...refused().error, nextMs } }, e, first)).toBeNull()
    }
    expect(refusal({ error: { ...refused().error, nextMs: null } }, e, first)).toEqual({ nextMs: null })
  })
})

it('understands every answer of the mock school', () => {
  for (const name of Object.keys(scenarios).filter((n) => n !== 'old' && n !== 'pending')) {
    const school = createObserver(name)
    const ask = (route: string, query: Record<string, string> = {}, access?: string) =>
      school.answer(route, new URLSearchParams(query), access) as [number, unknown]
    expect(environment(ask('environment')[1]), name).not.toBeNull()
    const e = current(ask('current', { format: '2' })[1])
    expect(e, name).not.toBeNull()
    if (!e || e === 'empty') continue
    const id = { format: '2', episodeId: e.episodeId, revision: e.revision }
    expect(restored(ask('current', id, e.access)[1], e)).not.toBeNull()
    for (const g of e.groups) {
      for (const s of g.segments) {
        const [status, body] = ask('frame', { ...id, atMs: String(s.startMs) }, e.access)
        expect([status, frame(body, e, g, s)], name).toEqual([200, true])
      }
    }
  }
})
