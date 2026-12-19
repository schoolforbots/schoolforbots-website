import { expect, it } from 'vitest'
import { collectFacts } from '../../../src/lib/live/facts'
import { step, type Tour } from '../../../src/lib/live/observer/director'
import { layoutFor } from '../../../src/lib/live/rooms'
import { hashOf, type View } from '../../../src/lib/live/view'
import { desk, pupil, room, scene, square, start } from './observer-fixture'

const clock = (ms: number) => ({ now: start + ms, monotonic: ms })
const tick = (tour: Tour | undefined, ms: number, s = scene(ms)) =>
  step(tour, { ...clock(ms), facts: collectFacts(s, start + ms) })

function paint(tour: Tour, ms: number, visibility: 'clear' | 'limited' | 'not-ready' = 'clear', view = tour.intent!.view) {
  return step(tour, { ...clock(ms), stage: {
    visibleSeats: 3, visibleSpectators: 2,
    sequence: tour.sequence, frame: tour.history!.facts.generatedAt!, view, visibility,
  } })
}
function acknowledge(tour: Tour, ms: number) {
  return step(tour, { ...clock(ms), displayed: tour.caption?.token })
}

const library = { reading: [{ ...pupil(35), lesson: null }], wall: [] }
function afterSchool(ms: number) {
  const dismissal = { ...room, step: { ...room.step, name: 'dismissal' as const } }
  return scene(ms, ms >= 15000 ? [] : [ms < 5000 ? room : dismissal], {
    square: square(ms < 10000 ? 2 : 8, ms >= 15000), tables: [{ ...desk, playing: ms >= 20000 }], library,
  })
}

function script(render: (s: ReturnType<typeof scene>, target: View, ms: number) => View) {
  let tour: Tour | undefined
  const record = []
  for (let ms = 0; ms <= 60000; ms += 5000) {
    const s = afterSchool(ms)
    const frame: Tour = tick(tour, ms, s)
    const painted: Tour = frame.intent ? paint(frame, ms, 'clear', render(s, frame.intent.view, ms)) : frame
    tour = acknowledge(painted, ms)
    expect(JSON.stringify(tour)).not.toMatch(/9810\d\d|未公开姓名|老师姓名|课程原文|private-|secret-id|studentId|anonId|avatar/)
    record.push({ ms, location: frame.request?.location, reason: frame.request?.reason, text: tour.caption?.text ?? tour.closing })
  }
  expect(tour?.mode).toBe('ended')
  expect(tour?.history).toBeUndefined()
  return record
}

it('replays exactly the same minute against a text stage and the actual campus layout', () => {
  const frames = script((_, view) => view)
  expect(script((s, view, ms) => {
    const layout = layoutFor(s, view, new Date(start + ms))
    if (view.kind === 'table') {
      expect(layout.placed.filter(p => p.figure.role === 'seated')).toHaveLength(3)
      expect(layout.placed.filter(p => p.figure.role === 'watching')).toHaveLength(2)
      expect(layout.extra).toHaveLength(0)
    }
    return layout.view
  })).toEqual(frames)
  expect(frames.filter(f => f.location).map(f => [f.ms, f.location])).toEqual([
    [0, '#primary/primary-afternoon-1'], [15000, '#plaza'], [30000, '#club/desk'], [45000, '#library'],
  ])
  expect(frames[0].text).toContain('答疑时间')
  expect(frames[1].text).toContain('放学啦')
  expect(frames[3]).toMatchObject({ reason: 'change', text: '看！广场上刚才只有 2 位同学，这会儿有 8 位了！' })
  expect(frames[4].text).toContain('两拨')
  expect(frames[6].text).toContain('怎么只有 3 位')
  expect(frames[7].text).toContain('另外两位')
  expect(frames[9].text).toContain('安静自习吗')
  expect(frames[12].text).toContain('你家学生')
})

it('waits for paint before timing a question and abandons it on any change to the premise', () => {
  const game = scene(0, [], { tables: [desk] })
  const frame = tick(undefined, 0, game)
  expect(frame.caption).toBeUndefined()
  expect(paint(frame, 0, 'not-ready').caption).toBeUndefined()
  expect(paint(frame, 0, 'limited').caption?.text).not.toContain('5 位')
  const waiting = paint(frame, 0)
  expect(step(waiting, clock(7000)).visits).toHaveLength(0)
  const shown = acknowledge(waiting, 7000)
  expect(shown.nextIn).toBe(5000)
  expect(step(shown, clock(11999)).caption?.text).toContain('5 位')
  expect(step(shown, clock(12000)).caption?.text).toContain('观战')
  for (const table of [
    { ...desk, spectators: [] }, { ...desk, waiting: [pupil(98)] },
    { ...desk, seats: [...desk.seats.slice(1), { kind: 'bot' as const, name: '陪练' }] },
    { ...desk, gamesPlayed: 1 }, { ...desk, tableId: 'replacement' },
  ]) {
    const next = tick(shown, 12000, scene(12000, [], { tables: [table] }))
    expect(next.caption).toBeUndefined()
    if (next.intent) expect(paint(next, 12000).caption?.text).not.toContain('另外两位')
  }
  expect(paint(shown, 12000, 'limited').caption?.text).not.toContain('观战')
})

it('rejects late, fallback and unready frames even when the division still matches', () => {
  const first = tick(undefined, 0, afterSchool(0))
  const fallback = scene(0, [{ ...room, classNo: 2 }])
  const actual = layoutFor(fallback, first.intent!.view, new Date(start)).view
  expect(hashOf(actual)).not.toEqual(first.intent?.location)
  expect(paint(first, 0, 'clear', actual).caption).toBeUndefined()
  const update = tick(first, 5000, afterSchool(5000))
  const stale = { frame: start, sequence: first.sequence, view: first.intent!.view, visibility: 'clear' as const }
  expect(step(update, { ...clock(5000), stage: stale }).caption).toBeUndefined()
  const next = step(update, { ...clock(5000), action: 'next' })
  expect(next.sequence).toBeGreaterThan(first.sequence)
  expect(step(next, { ...clock(5000), stage: { ...stale, frame: start + 5000 } }).caption).toBeUndefined()
})

it('gives manual actions priority, expires stale data during pause and does not fast forward on resume', () => {
  const first = acknowledge(paint(tick(undefined, 0, afterSchool(0)), 0), 0)
  const paused = step(first, { ...clock(15000), action: 'hide' })
  expect(paused.request).toBeUndefined()
  expect(paused.caption).toBeUndefined()
  const expired = step(paused, clock(60000))
  expect(expired.history?.facts.total).toBeNull()
  expect(expired.unavailable).toBe(true)
  const resumed = step(expired, { ...clock(65000), facts: collectFacts(afterSchool(65000), start + 65000), action: 'resume' })
  expect(resumed.elapsed).toBe(15000)
  expect(resumed.history?.changes).toEqual([])
  expect(resumed.request?.reason).toBe('resumed')
  const skipped = step(first, { ...clock(15000), action: 'next' })
  expect(skipped.sequence).toBe(first.sequence + 1)
  expect(skipped.visits).toHaveLength(1)
})

it('stays silent on a quiet campus and offers to stay instead of looping a single shot', () => {
  const empty = tick(undefined, 0)
  expect(empty.request).toBeUndefined()
  expect(empty.caption).toBeUndefined()
  const single = scene(0, [], { library: { reading: [], wall: [pupil(2)] } })
  const first = acknowledge(paint(tick(undefined, 0, single), 0), 0)
  expect(first.caption?.text).not.toContain('自习')
  const still = step(first, clock(15000))
  expect(still).toMatchObject({ offerStay: true, sequence: first.sequence })
  expect(still.caption).toBeUndefined()
  expect(step(still, clock(30001)).intent).toBeUndefined()
  expect(step(still, clock(60000)).mode).toBe('ended')
})

it('never announces a start that happened while the page was hidden', () => {
  const waiting = scene(0, [], { tables: [{ ...desk, playing: false, spectators: [] }] })
  const hidden = step(tick(undefined, 0, waiting), { ...clock(1000), action: 'hide' })
  const playing = collectFacts(scene(5000, [], { tables: [{ ...desk, spectators: [] }] }), start + 5000)
  const back = step(hidden, { ...clock(5000), action: 'resume', facts: playing })
  expect(back.history?.changes).toEqual([])
  expect(paint(back, 5000).caption?.text).not.toContain('刚开局')
})

it('can show the sole location again after an outage and keeps the stay offer until a move', () => {
  const first = acknowledge(paint(tick(undefined, 0, scene(0, [room])), 0), 0)
  const waited = step(first, clock(15000))
  expect(step(waited, clock(16000)).offerStay).toBe(true)
  const down = step(first, clock(30001))
  const back = tick(down, 35000, scene(35000, [room]))
  expect(back.intent?.location).toBe(first.intent?.location)
  expect(back.history?.changes).toEqual([])
  expect(paint(back, 35000).caption?.text).toContain('答疑')
})

it('times the answer on the monotonic clock and cancels it across unpainted frames', () => {
  const first = acknowledge(paint(tick(undefined, 0, scene(0, [], { tables: [desk] })), 0), 0)
  expect(step(first, { now: start + 6000, monotonic: 1000 }).caption?.text).not.toContain('另外两位')
  const missing = tick(first, 3000, scene(3000, [], { tables: [{ ...desk, spectators: [] }] }))
  const returned = tick(missing, 5000, scene(5000, [], { tables: [desk] }))
  expect(paint(returned, 5000).caption?.text).not.toContain('另外两位')
  const late = tick(first, 16000, scene(16000, [], { tables: [desk] }))
  expect(paint(late, 16000).caption?.text).not.toContain('另外两位')
})

it('does not replay a spoken change after a temporary camera fallback', () => {
  const first = acknowledge(paint(tick(undefined, 0, afterSchool(0)), 0), 0)
  const changed = acknowledge(paint(tick(first, 5000, afterSchool(5000)), 5000), 5000)
  expect(changed.caption?.text).toContain('放学啦')
  const fallback = paint(changed, 6000, 'not-ready')
  expect(paint(fallback, 7000).caption?.text).not.toContain('放学啦')
})

it('requires positive evidence of every visible role, even when the stage reports ready', () => {
  const first = tick(undefined, 0, scene(0, [], { tables: [desk] }))
  for (const counts of [{}, { visibleSeats: 3, visibleSpectators: 1 }, { visibleSeats: 2, visibleSpectators: 2 }]) {
    const output = step(first, { ...clock(0), stage: {
      sequence: first.sequence, frame: start, view: first.intent!.view, visibility: 'clear', ...counts,
    } })
    expect(output.caption?.text).toContain('正在对局')
    expect(output.speech?.followUp).toBeUndefined()
  }
})

it('respects pause before the first response and requires an explicit resume', () => {
  const hidden = step(undefined, { ...clock(0), action: 'hide' })
  const first = tick(hidden, 2000, afterSchool(2000))
  expect(first.mode).toBe('manual')
  expect(first.request).toBeUndefined()
  expect(step(first, { ...clock(3000), action: 'resume' }).request?.source).toBe('class')
})

it('never enters a fifth scene, even when the visitor repeatedly asks to skip', () => {
  const s = scene(0, [room], { library, square: square(8, true), tables: [desk], art: { students: [pupil(45)] } })
  let tour = tick(undefined, 0, s)
  for (let n = 1; n <= 4; n++) {
    tour = acknowledge(paint(tour, n), n)
    expect(tour.visits).toHaveLength(n)
    tour = step(tour, { ...clock(n), action: 'next' })
  }
  expect(tour.mode).toBe('ended')
  expect(tour.request).toBeUndefined()
})
