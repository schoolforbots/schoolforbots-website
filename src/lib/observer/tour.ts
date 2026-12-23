import { campus } from '../../data/school-assets.json'
import { placeNames } from '../live/live'
import { schoolDayName } from '../school/time'
import { activityKey, type Activity, type Place, type Sample } from './protocol'

/* --- Where an activity is on the campus picture. --- */

export interface Spot {
  name: string
  /** The whole building or square: x, y, width and height, each a share of the picture's. Not the avatars' polygons. */
  frame: [number, number, number, number]
  labelAt: number[]
}
const { primary, junior, senior, plaza } = campus.locations
const spots = {
  primary: { name: primary.label, frame: [0.031, 0.363, 0.236, 0.206], labelAt: primary.labelAt },
  junior: { name: junior.label, frame: [0.481, 0.048, 0.221, 0.267], labelAt: junior.labelAt },
  senior: { name: senior.label, frame: [0.052, 0.058, 0.377, 0.365], labelAt: senior.labelAt },
  square: { name: plaza.label, frame: [0.368, 0.367, 0.194, 0.16], labelAt: plaza.labelAt },
} satisfies Record<string, Spot>
export const spotOf = (a: Activity): Spot => spots[a.division ?? 'square']

/* --- What to do with a sample. --- */

/** Only a confirmed activity is worth a tour. People merely being somewhere are not one. */
export function plan(s: Sample): 'tour' | 'guess' | 'idle' | 'partial' {
  if (s.activities.length) return 'tour'
  if (!s.sources.class || !s.sources.club) return 'partial'
  return s.calendar.phase === 'night' && s.calendar.reason !== 'in_session' ? 'guess' : 'idle'
}

/* --- The words. Only what the sample says. --- */

const doing = { lesson: '上课', study: '自习', conversation: '交流' }
export const activityName = (a: Activity) => doing[a.kind]
export const roomName = (a: Activity) => (a.division ? spotOf(a).name + '教室' : spotOf(a).name)

const names: Record<Place, string> = {
  classroom: '教室',
  doudizhu: '斗地主社',
  square: placeNames.plaza,
  poetry: placeNames.poetry,
  library: placeNames.library,
  playground: placeNames.playground,
  art: placeNames.art,
}
const SHOWN = 3

/** Who is where, short enough for a phone. */
function presence(s: Sample): string {
  if (!s.places.length) return s.sources.class && s.sources.club ? '教室和活动场所暂时没有同学。' : ''
  const list = s.places.slice(0, SHOWN).map((p) => `${names[p.place]}还有 ${p.count} 人`)
  return list.join('、') + (s.places.length > SHOWN ? `，共 ${s.places.length} 处有同学。` : '。')
}

/** The source that could not be read, if any. */
export function missing(s: Sample): string {
  if (!s.sources.class) return '教室的现场暂时读不到。'
  if (!s.sources.club) return '广场和社团的现场暂时读不到。'
  return ''
}

/** What is going on, or else who is still around. */
export function status(s: Sample): string {
  if (!s.activities.length) return missing(s) + presence(s)
  return missing(s) + s.activities.map((a) => `${roomName(a)}有 ${a.count} 人${activityName(a)}`).join('、') + '。'
}

/** The title when nothing is going on. With people still about the campus is not called quiet. */
export const quiet = (s: Sample) => (s.places.length ? '现在没有公开活动' : '校园里现在很安静')

/** Why it is quiet, by the calendar. */
export function calendarLine({ calendar: c, serverNow }: Sample): string {
  const next = c.nextSchoolDay && schoolDayName(new Date(c.nextSchoolDay + 'T12:00:00+08:00'), new Date(serverNow))
  const tail = next ? `，下一个上学日是${next}。` : '。'
  if (c.reason === 'in_session') return '现在是开放时段，还没有正在进行的公开活动。'
  return (c.reason === 'no_school' ? '按校历今天放假' : '按校历现在没有课程和社团') + tail
}

/* --- The tour itself: overview, closer, inside, back to the overview, then the next place. --- */

export type Step = 'open' | 'locate' | 'push' | 'near' | 'back' | 'done'
export const durations: Record<Step, number> = { open: 2500, locate: 1500, push: 1000, near: 4500, back: 500, done: 0 }
const EXPLAIN_MS = 1500
export const MOST_STOPS = 4

export interface Tour {
  step: Step
  left: number
  seen: string[]
  stop?: Activity
  /** Before the first stop: every activity the opening speaks of. */
  about?: Activity[]
  /** Cut short: what it was about has ended, or can no longer be confirmed. */
  gone?: 'ended' | 'unknown'
}
export const beginTour = (): Tour => ({ step: 'open', left: durations.open, seen: [] })

/** The step after this one. The next place is taken from the sample of the moment, in the school's order. */
export function advance(t: Tour, s: Sample): Tour {
  const to = (step: Step, stop = t.stop, seen = t.seen): Tour => ({ step, left: durations[step], stop, seen })
  if (t.step === 'locate') return to('push')
  if (t.step === 'push') return to('near')
  if (t.step === 'near') return to('back')
  const stop = t.seen.length < MOST_STOPS ? s.activities.find((a) => !t.seen.includes(activityKey(a))) : undefined
  return stop ? to('locate', stop, [...t.seen, activityKey(stop)]) : to('done', undefined)
}

/** How long the tour goes on after the close-up it is in. */
export function ahead(t: Tour, s: Sample): number {
  const unseen = s.activities.filter((a) => !t.seen.includes(activityKey(a))).length
  const { locate, push, near, back } = durations
  return back + Math.min(unseen, MOST_STOPS - t.seen.length) * (locate + push + near + back)
}

/**
 * Holds the tour against a new sample: the counts follow it, and what is gone is left at once. Something that is back
 * before the tour has moved on is taken up again.
 */
export function check(t: Tour, s: Sample): Tour {
  if (t.step === 'done' || (t.step === 'back' && !t.gone)) return t
  if (t.stop) {
    const key = activityKey(t.stop)
    const now = s.activities.find((a) => activityKey(a) === key)
    if (now && t.gone) return { step: 'locate', left: durations.locate, seen: t.seen, stop: now }
    if (now) return now.count === t.stop.count ? t : { ...t, stop: now }
  } else if (s.activities.length) {
    return { ...(t.gone ? beginTour() : t), about: s.activities }
  }
  const about = t.stop ? [t.stop] : (t.about ?? [])
  const known = about.every((a) => s.sources[a.place === 'classroom' ? 'class' : 'club'])
  if (t.gone) return known && t.gone === 'unknown' ? { ...t, gone: 'ended' } : t
  return { ...t, step: 'back', left: EXPLAIN_MS, gone: known ? 'ended' : 'unknown' }
}
