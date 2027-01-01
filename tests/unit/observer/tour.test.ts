import { describe, expect, it } from 'vitest'
import type { Activity, Sample } from '../../../src/lib/observer/protocol'
import { advance, beginTour, calendarLine, check, durations, MOST_STOPS, plan, status, type Tour } from '../../../src/lib/observer/tour'

const lesson: Activity = { place: 'classroom', division: 'primary', kind: 'lesson', count: 8 }
const talk: Activity = { place: 'square', division: null, kind: 'conversation', count: 3 }
const at = Date.parse('2027-01-14T16:00:05Z')
const sample = (more: Partial<Sample> = {}): Sample => ({
  serverNow: at,
  sampledAt: at - 400,
  validUntil: at + 4600,
  sources: { class: true, club: true },
  places: [],
  calendar: { phase: 'night', reason: 'after_hours', nextSchoolDay: '2027-01-15' },
  activities: [],
  ...more,
})
const classOut = { class: false, club: true }

describe('what a sample leads to', () => {
  const day = { phase: 'day', reason: 'after_hours', nextSchoolDay: null } as const
  const library = [{ place: 'library' as const, count: 1 }]
  it.each<[string, Partial<Sample>, string]>([
    ['a quiet night', {}, 'guess'],
    ['people merely around at night', { places: library }, 'guess'],
    ['a night still in session', { calendar: { ...day, phase: 'night', reason: 'in_session' } }, 'idle'],
    ['a quiet day', { calendar: day }, 'idle'],
    ['an activity at midnight', { activities: [talk] }, 'tour'],
    ['an activity with a source out', { activities: [talk], sources: classOut }, 'tour'],
    ['nothing confirmed with a source out', { places: library, sources: classOut }, 'partial'],
  ])('%s', (_, more, expected) => expect(plan(sample(more))).toBe(expected))

  it('never calls the campus empty while someone is there, and names the source that is out', () => {
    expect(status(sample({ places: library }))).toBe('图书馆还有 1 人。')
    expect(status(sample({ sources: classOut }))).toBe('教室的现场暂时读不到。')
    expect(status(sample())).toBe('教室和活动场所暂时没有同学。')
  })

  it('explains the quiet by the calendar only', () => {
    expect(calendarLine(sample())).toBe('按校历现在没有课程和社团，下一个上学日是今天。')
    expect(calendarLine(sample({ calendar: { phase: 'night', reason: 'no_school', nextSchoolDay: null } }))).toBe('按校历今天放假。')
  })
})

describe('the tour', () => {
  const steps = (s: Sample) => {
    const all: Tour[] = [beginTour()]
    while (all.at(-1)!.step !== 'done') all.push(advance(all.at(-1)!, s))
    return all
  }

  it('returns to the overview between two places and ends well within a minute', () => {
    const all = steps(sample({ activities: [lesson, talk] }))
    expect(all.map((t) => t.step)).toEqual(['open', 'locate', 'push', 'near', 'back', 'locate', 'push', 'near', 'back', 'done'])
    const four: Activity[] = [lesson, { ...lesson, division: 'junior' }, { ...lesson, division: 'senior' }, talk]
    const long = steps(sample({ activities: four }))
    expect(long.filter((t) => t.step === 'near')).toHaveLength(MOST_STOPS)
    expect(long.reduce((sum, t) => sum + t.left, 0)).toBeLessThan(40_000)
    expect(durations.near).toBeGreaterThanOrEqual(4000)
  })

  it('leaves at once when the activity is gone, and tells an ended one from one it cannot confirm', () => {
    const near = steps(sample({ activities: [lesson, talk] }))[3]
    const s = sample({ activities: [talk] })
    expect(check(near, s)).toMatchObject({ step: 'back', gone: 'ended' })
    expect(check(near, { ...s, sources: classOut })).toMatchObject({ step: 'back', gone: 'unknown' })
    expect(advance(check(near, s), s).stop).toEqual(talk)
    expect(check(near, sample({ activities: [{ ...lesson, count: 5 }] }))).toMatchObject({ step: 'near', stop: { count: 5 } })
  })
})
