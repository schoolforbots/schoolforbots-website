import { expect, it } from 'vitest'
import { collectFacts } from '../../../src/lib/live/facts'
import { advance, type History } from '../../../src/lib/live/observer/changes'
import { at, desk, room, scene, square, start } from './observer-fixture'

function growth(counts: number[], times = counts.map((_, i) => i * 5000)) {
  let last: History | undefined
  return counts.map((n, i) => {
    const ms = times[i]
    const facts = collectFacts(scene(ms, [], { square: square(n) }), start + ms)
    last = advance(last, facts, start + ms)
    return last
  })
}

it('requires two independent samples of net growth and uses actual attendance on confirmation', () => {
  expect(growth([2, 8, 2])[2].changes).toEqual([])
  const frames = growth([2, 8, 7, 7, 8, 15, 15])
  expect(frames[1].pending?.from).toBe(2)
  expect(frames[2].changes).toMatchObject([{ kind: 'growth', from: 2, to: 7 }])
  expect(frames[3].changes).toEqual(frames[2].changes)
  for (const frame of frames.slice(4)) expect(frame.changes).toEqual([])
  expect(growth([2, 8, 8], [0, 5000, 21000])[2].changes).toEqual([])
})

it('does not confirm with a cached source, older packet, outage, closed square or after midnight', () => {
  const pending = growth([2, 8])[1]
  const replay = collectFacts(scene(10000, [], { generatedAt: at(5000), square: square(8) }), start + 10000)
  const cached = advance(pending, { ...replay, generatedAt: start + 10000 }, start + 10000)
  expect(cached.changes).toEqual([])
  expect(advance(cached, replay, start + 10000).changes).toEqual([])
  const fresh = collectFacts(scene(15000, [], { square: square(8) }), start + 15000)
  for (const data of [{ ...replay, clubAt: null }, { ...replay, squareOpen: false }]) {
    const gap = advance(pending, { ...data, generatedAt: start + 10000 }, start + 10000)
    expect(advance(gap, fresh, start + 15000).changes).toEqual([])
  }
  const midnight = 9 * 3600_000
  expect(growth([2, 8, 8], [midnight - 10000, midnight - 5000, midnight])[2].changes).toEqual([])
})

it('requires an observed start at the same table and expires changes after exactly fifteen seconds', () => {
  const first = advance(undefined, collectFacts(scene(0, [], { tables: [{ ...desk, playing: false }] }), start), start)
  const playing = collectFacts(scene(5000, [], { tables: [desk] }), start + 5000)
  expect(advance(undefined, playing, start + 5000).changes).toEqual([])
  const game = advance(first, playing, start + 5000)
  expect(game.changes[0]?.kind).toBe('game')
  expect(advance(game, playing, start + 19999).changes).toHaveLength(1)
  expect(advance(game, playing, start + 20000).changes).toEqual([])
  for (const table of [{ ...desk, tableId: 'new' }, { ...desk, gamesPlayed: 1 }, { ...desk, seats: [] }]) {
    const other = collectFacts(scene(10000, [], { tables: [table] }), start + 10000)
    expect(advance(first, other, start + 10000).changes).toEqual([])
    expect(advance(game, other, start + 10000).changes).toEqual([])
  }
})

it('only identifies a lesson transition in the same session, never from an empty or vanished class', () => {
  const first = advance(undefined, collectFacts(scene(0, [room]), start), start)
  const next = { ...room, step: { ...room.step, name: 'dismissal' as const } }
  const frame = (rooms: typeof room[]) => advance(first, collectFacts(scene(5000, rooms), start + 5000), start + 5000)
  expect(frame([next]).changes).toMatchObject([{ kind: 'lesson', step: 'dismissal' }])
  expect(frame([{ ...next, startsAt: at(5000) }]).changes).toEqual([])
  expect(frame([{ ...next, kind: 'study' }]).changes).toEqual([])
  expect(frame([{ ...next, students: [] }]).changes).toEqual([])
  expect(frame([]).changes).toEqual([])
})
