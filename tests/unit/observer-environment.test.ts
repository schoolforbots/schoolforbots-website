import { expect, it } from 'vitest'
import { environment } from '../../src/lib/observer/protocol'

const now = Date.UTC(2026, 11, 1)
const ok = { state: 'ok', sampledAt: now - 50 }
const unavailable = { state: 'unavailable', sampledAt: null }
const future = { state: 'ok', sampledAt: now + 86400000 }
const current = {
  schemaVersion: 1,
  state: 'active',
  serverNow: now,
  sampledAt: ok.sampledAt,
  validUntil: now + 6000,
  sources: { class: ok, club: ok },
  places: [{ place: 'square', count: 4 }],
}
it('checks the clock on the aggregate and every source, including the later one', () => {
  expect(environment({ ...current, sampledAt: future.sampledAt, sources: { class: future, club: future } })).toBe(false)
  expect(environment({ ...current, sources: { class: ok, club: { state: 'ok', sampledAt: now + 1 } } })).toBe(false)
  expect(
    environment({ ...current, state: 'partial', sources: { class: { ...future, state: 'stale' }, club: ok } }),
  ).toBe(false)
})
it('rejects expired, unrepresentable and contradictory samples', () => {
  expect(environment({ ...current, validUntil: now })).toBe(false)
  const old = { state: 'ok', sampledAt: now - 86400000 }
  expect(environment({ ...current, sampledAt: old.sampledAt, sources: { class: old, club: old } })).toBe(false)
  expect(environment({ ...current, validUntil: Number.MAX_SAFE_INTEGER })).toBe(false)
  expect(environment({ ...current, state: 'quiet' })).toBe(false)
  expect(environment({ ...current, state: 'partial', sources: { class: ok, club: unavailable } })).toBe(false)
  expect(environment({ ...current, state: 'partial', sources: { class: unavailable, club: unavailable } })).toBe(false)
})
it('keeps only confirmed places for a partial report', () => {
  expect(environment(current)).toBe(true)
  expect(environment({ ...current, places: [], state: 'quiet' })).toBe(true)
  expect(environment({ ...current, state: 'partial', sources: { class: unavailable, club: ok } })).toBe(true)
  expect(
    environment({
      ...current,
      state: 'partial',
      sources: { class: ok, club: { state: 'stale', sampledAt: now - 60000 } },
      places: [{ place: 'classroom', count: 2 }],
    }),
  ).toBe(true)
})
