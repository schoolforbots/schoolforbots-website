import { expect, it } from 'vitest'
import { collectFacts, STALE_MS } from '../../../src/lib/live/facts'
import { observe, type Evidence } from '../../../src/lib/live/observer/evidence'
import { at, room, scene, square, start } from './observer-fixture'

function frame(ms: number, classMs = ms, clubMs = ms) {
  return collectFacts({
    ...scene(ms, [room], { square: square(2) }),
    classAt: at(classMs), clubAt: at(clubMs), plazaAt: at(clubMs),
  }, start + ms)
}
const read = (prev: Evidence | undefined, ms: number) => observe(prev, frame(ms), start + ms)

it('drops each expired source on a wake, even without another fetch', () => {
  for (const offset of [-1, 1]) {
    const f = frame(0, Math.min(offset, 0), Math.min(-offset, 0))
    const first = observe(undefined, f, start).evidence
    const half = observe(first, f, start + STALE_MS).evidence
    expect(half.facts.rooms).toHaveLength(offset < 0 ? 0 : 1)
    expect(half.facts.plaza?.present).toBe(offset < 0 ? 2 : undefined)
    expect(half.facts.total).toBeNull()
    const expired = observe(half, f, start + STALE_MS + 1).evidence
    expect(expired.facts).toMatchObject({ classAt: null, clubAt: null, total: null, rooms: [], plaza: null })
    expect(read(expired, STALE_MS + 2)).toMatchObject({ classroom: undefined, club: undefined })
  }
})

it('rejects older packets, breaks only the affected source and starts a new baseline on recovery', () => {
  const first = read(undefined, 1000).evidence
  expect(read(first, 0).evidence).toEqual(first)
  expect(read(first, 1000).evidence).toEqual(first)
  const skewed = observe(first, frame(5000, 5000, 0), start + 5000)
  expect(skewed.classroom).toBeDefined()
  expect(skewed.club).toBeUndefined()
  expect(skewed.evidence.facts.plaza).toBeNull()
  expect(read(skewed.evidence, 10000).club).toBeUndefined()
  expect(read(first, 16000).club).toBeDefined()
  expect(read(first, 16001).club).toBeUndefined()
  const midnight = 9 * 3600_000
  expect(read(read(undefined, midnight - 1).evidence, midnight)).toMatchObject({ classroom: undefined, club: undefined })
})
