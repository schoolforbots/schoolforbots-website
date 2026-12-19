import { expect, it } from 'vitest'
import { collectFacts, STALE_MS } from '../../../src/lib/live/facts'
import { summarize, summarizeFacts } from '../../../src/lib/live/summary'
import { at, desk, pupil, room, scene, square, start } from './observer-fixture'

it('counts the people present separately from participants and groups, and only exports aggregate evidence', () => {
  const s = scene(0, [room], {
    square: square(8, true), tables: [desk],
    library: { reading: [{ ...pupil(90), lesson: null }], wall: [pupil(91)] },
  })
  const facts = collectFacts(s, start)
  expect(facts.plaza).toEqual({ present: 8, chatting: 5, groups: 2 })
  expect(facts.places).toMatchObject({ reading: 1, wall: 1 })
  expect(summarizeFacts(facts).shots.map(s => s.count)).toEqual([6, 3, 5, 2])
  expect(JSON.stringify(facts)).not.toMatch(/9810\d\d|未公开姓名|secret-id|private-|老师姓名|课程原文|studentId|anonId|avatar|members/)
  expect(collectFacts({ ...s, figures: [...s.figures].reverse() }, start)).toEqual(facts)
})

it('keeps non-playing tables, spectators, waiting students, disconnected seats and bots distinct', () => {
  const waiting = { ...desk, spectators: [], waiting: desk.spectators }
  const a = scene(0, [], { tables: [desk] })
  const b = scene(0, [], { tables: [waiting] })
  expect(summarize(a, start)).toEqual(summarize(b, start))
  expect(collectFacts(a, start).tables[0]).toMatchObject({ online: 3, watching: 2, waiting: 0 })
  expect(collectFacts(b, start).tables[0]).toMatchObject({ online: 3, watching: 0, waiting: 2 })
  const between = scene(0, [], { tables: [{ ...desk, playing: false, seats: [
    { kind: 'student', online: false, person: pupil(10) }, { kind: 'bot', name: '陪练' },
  ] }] })
  expect(collectFacts(between, start).tables[0]).toMatchObject({ playing: false, online: 0, bots: 1, away: 1 })
  expect(summarize(between, start).shots[0].view.kind).toBe('hall')
})

it('distinguishes sessions in the same room and never uses the class clock to keep the square alive', () => {
  const a = scene(0, [room])
  const b = scene(0, [{ ...room, startsAt: at(1000) }])
  expect(summarize(a, start)).toEqual(summarize(b, start))
  expect(collectFacts(a, start).rooms).not.toEqual(collectFacts(b, start).rooms)
  const s = scene(0, [room], { generatedAt: at(-STALE_MS), square: square(1), tables: [desk] })
  expect(collectFacts(s, start).plaza?.present).toBe(1)
  const facts = collectFacts(s, start + 1)
  expect(facts).toMatchObject({ clubAt: null, plaza: null, tables: [], total: null })
  expect(summarizeFacts(facts)).toMatchObject({ state: 'partial', shots: [{ count: 6 }] })
})
