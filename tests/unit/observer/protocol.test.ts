import { describe, expect, it } from 'vitest'
import {
  current,
  environment,
  frame,
  restored,
  validCanvas,
  withdrawn,
  type Episode,
} from '../../../src/lib/observer/protocol'
import { shot } from '../../../src/lib/observer/scene'
import { sample } from '../../../scripts/mock-observer.mjs'

function record(mode: string, atMs: number) {
  const [, index] = sample(mode, 'current', new URLSearchParams(), undefined)
  const episode = current(index) as Episode
  const { episodeId, revision, access } = episode
  const [, data] = sample(mode, 'frame', new URLSearchParams({ episodeId, revision, atMs: String(atMs) }), access)
  if (!frame(data, episode, atMs)) throw Error('invalid sample')
  return { episode, data }
}

describe('recorded campus', () => {
  it('requires a continuous index with no preview fields or duplicate ids', () => {
    const { episode: e } = record('day', 0)
    expect(current({ ...e, title: 'preview' })).toBeNull()
    expect(current({ ...e, durationMs: e.durationMs + 1 })).toBeNull()
    expect(current({ ...e, segments: e.segments.slice(1) })).toBeNull()
    expect(
      current({ ...e, segments: e.segments.map((s) => ({ ...s, segmentId: e.segments[0].segmentId })) }),
    ).toBeNull()
    expect(current({ ...e, schemaVersion: 2 })).toBeNull()
  })
  it('cannot extend the original window or accept a new access marker', () => {
    const { episode: e } = record('day', 0)
    const { episodeId, revision, serverNow, windowEndsAt } = e
    const ok = { episodeId, revision, serverNow, windowEndsAt, status: 'ready' }
    expect(restored(ok, e)).toBe(true)
    expect(restored({ ...ok, windowEndsAt: windowEndsAt + 1 }, e)).toBe(false)
    expect(restored({ ...ok, access: e.access }, e)).toBe(false)
    expect(restored({ ...ok, serverNow: windowEndsAt }, e)).toBe(false)
  })
  it('fits every target and never substitutes a different segment or actor', () => {
    const { episode: e, data } = record('day', 5000)
    const view = shot(data.scene, data.focus)
    for (const { box } of data.scene.actors) {
      expect(view.x).toBeLessThanOrEqual(box.x)
      expect(view.y).toBeLessThanOrEqual(box.y)
      expect(view.x + view.width).toBeGreaterThanOrEqual(box.x + box.width)
      expect(view.y + view.height).toBeGreaterThanOrEqual(box.y + box.height)
    }
    expect(frame(data, e, 4999)).toBe(false)
    expect(frame({ ...data, scene: { ...data.scene, actors: [] } }, e, 5000)).toBe(false)
    expect(frame({ ...data, revision: e.episodeId }, e, 5000)).toBe(false)
  })
  it('rejects answers in a hint, bad dates, incomplete art and an unsafe skip', () => {
    const { episode: e, data } = record('guess', 9999)
    expect(data.art?.phase).toBe('hint')
    expect(data.art?.answer).toBeUndefined()
    const reveal = record('guess', 10000).data
    expect(reveal.art?.answer).toBeTruthy()
    for (const invalid of [{ answer: reveal.art?.answer }, { createdOn: '2026-02-30' }, { rows: [] }]) {
      expect(frame({ ...data, art: { ...data.art, ...invalid } }, e, 9999)).toBe(false)
    }
    expect(frame({ ...data, skipToMs: 15000 }, e, 9999)).toBe(false)
    expect(frame({ ...reveal, art: { ...reveal.art, phase: 'closing' } }, e, 10000)).toBe(false)
  })
  it('does not accept frame text or answers on the separate canvas renewal', () => {
    const { episode: e, data } = record('guess', 0)
    const { episodeId, revision } = e
    const { serverNow, validUntil, renewAfterMs, policyVersion, canvasGroup } = data
    const lease = { episodeId, revision, serverNow, validUntil, renewAfterMs, policyVersion, canvasGroup }
    expect(validCanvas(lease, e, canvasGroup!)).toBe(true)
    expect(validCanvas({ ...lease, answer: 'x' }, e, canvasGroup!)).toBe(false)
    expect(validCanvas({ ...lease, validUntil: serverNow }, e, canvasGroup!)).toBe(false)
  })
  it('only accepts an explicitly confirmed end or a later cut on withdrawal', () => {
    const { episode: e } = record('guess', 5000)
    const code = 'CONTENT_UNAVAILABLE'
    const next = (nextMs: unknown) => withdrawn({ error: { code, nextMs } }, e, 5000)
    expect(next(null)).toBe(e.durationMs)
    expect(next(20000)).toBe(20000)
    for (const n of [0, 5000, 5001, e.durationMs, '20000', undefined]) expect(next(n)).toBeUndefined()
    expect(withdrawn({ error: { code } }, e, 5000)).toBeUndefined()
  })
})

describe('live environment', () => {
  const ok = { state: 'ok', sampledAt: 900 }
  const out = { state: 'unavailable', sampledAt: null }
  const quiet = {
    schemaVersion: 1,
    state: 'quiet',
    sampledAt: 900,
    serverNow: 1000,
    validUntil: 2000,
    sources: { class: ok, club: ok },
    places: [],
  }
  const places = [{ place: 'square', count: 1 }]
  it('keeps incomplete samples separate from quiet even without a crowd', () => {
    expect(environment(quiet)).toBe(true)
    expect(environment({ ...quiet, state: 'active', places })).toBe(true)
    const partial = { ...quiet, sources: { class: out, club: ok } }
    expect(environment(partial)).toBe(false)
    expect(environment({ ...partial, state: 'partial' })).toBe(true)
    expect(environment({ ...partial, state: 'partial', places })).toBe(true)
    expect(environment({ ...partial, state: 'partial', sources: { class: out, club: out } })).toBe(false)
  })
  it('rejects stale, inconsistent, duplicate or identifying place data', () => {
    for (const patch of [
      { state: 'stale' },
      { state: 'down' },
      { validUntil: 1000 },
      { sampledAt: 901 },
      { places },
      { state: 'active', places: places.concat(places) },
      { state: 'active', places: [{ ...places[0], name: 'test' }] },
    ]) {
      expect(environment({ ...quiet, ...patch })).toBe(false)
    }
  })
})
