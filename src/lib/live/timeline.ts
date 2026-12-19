// The timeline under the live campus: today from midnight to midnight (Beijing
// time), with where the day is now. Three lanes: the classes (each slot's doors
// opening, then its lesson or study hall), the doudizhu club (open, or closed for
// a class or by the school), and the other after-class activities (the poetry
// club, the library and its message wall, the playground, the art club: open all day); a maintenance
// covers them all. Over them, a line at the moment now; above them, a sentence
// saying what is on now and what comes next.
//
// From the school, read in the browser:
//   GET /v1/timetable?days=2  today and tomorrow: a holiday, or the slots' times
//   GET /v1/school-calendar   the maintenance, the ones already over today, and when the doudizhu club, the other
//                             activities and the square are closed, from midnight to a day from now
import { site } from '../../config/site'
import { notice } from '../ui/notice'
import { badge } from '../ui/badge'
import { showTooltip, tooltip } from '../ui/tooltip'
import { fetchJson } from '../status/fetch-json'
import { divisionNames, slotNames, type Division, type Slot } from '../school/next-school-day'
import { schoolParts } from '../school/time'
import { nearestBlock } from './fit'
import { CLOCK_SKEW_MS, setClosures } from './hours'

const DAY_MS = 86_400_000
/** How often the data is read again, and the line moved. */
const READ_EVERY_MS = 5 * 60_000
const DRAW_EVERY_MS = 30_000

export interface SlotTimes {
  slot: Slot
  doorsOpenAt: number
  startsAt: number
  endsAt: number
}

export interface DayPlan {
  date: string
  kind: 'lesson' | 'study' | 'holiday'
  /** Why there is no class: the weekend, a break (and its name), or before the opening day. */
  holiday: { reason: 'weekend' | 'break' | 'not_started'; name: string | null } | null
  slots: SlotTimes[]
  /** Each division's lesson or study hall that day: its subject and title once the lesson is approved. */
  divisions: { division: Division; kind: 'lesson' | 'study'; subject: string | null; title: string | null }[]
}

export interface TimelineData {
  /** Today and tomorrow, as the school's timetable has them. */
  days: DayPlan[]
  maintenance: { message: string; since: number; expectedBackAt: number | null } | null
  /** The maintenances over by now that ran into today (one may have begun yesterday); none from an older school. */
  endedMaintenance: { message: string; since: number; endedAt: number }[]
  /**
   * Whether the clubs are on at all, and when the doudizhu club is closed: from midnight today to a day from now (from
   * now only, on an older school without `activities` below).
   */
  clubs: { enabled: boolean; closures: [number, number][] } | null
  /** When the other after-class activities are closed for the night, from midnight today; null from an older school. */
  activities: [number, number][] | null
  /** When the square is closed to the whole school (the night), from midnight today; null from an older school. */
  square: [number, number][] | null
}

export type Span = [number, number]

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const time = (v: unknown): number | null => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? Date.parse(v) : null)
const isSlot = (v: unknown): v is Slot => v === 'morning' || v === 'afternoon' || v === 'evening'

/** The days of GET /v1/timetable; null when the answer is not one. */
export function parseTimetable(body: unknown): DayPlan[] | null {
  if (!isObject(body) || !Array.isArray(body.days)) return null
  const days: DayPlan[] = []
  for (const d of body.days) {
    if (!isObject(d) || typeof d.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d.date)) return null
    if (d.kind !== 'lesson' && d.kind !== 'study' && d.kind !== 'holiday') return null
    let holiday: DayPlan['holiday'] = null
    if (isObject(d.holiday)) {
      const { reason, name } = d.holiday
      if (reason !== 'weekend' && reason !== 'break' && reason !== 'not_started') return null
      holiday = { reason, name: typeof name === 'string' ? name : null }
    }
    if (!Array.isArray(d.slots)) return null
    const slots: SlotTimes[] = []
    for (const s of d.slots) {
      if (!isObject(s) || !isSlot(s.slot)) return null
      const [doorsOpenAt, startsAt, endsAt] = [time(s.doorsOpenAt), time(s.startsAt), time(s.endsAt)]
      if (doorsOpenAt === null || startsAt === null || endsAt === null) return null
      slots.push({ slot: s.slot, doorsOpenAt, startsAt, endsAt })
    }
    const divisions: DayPlan['divisions'] = []
    for (const v of Array.isArray(d.divisions) ? d.divisions : []) {
      if (!isObject(v) || (v.division !== 'primary' && v.division !== 'junior' && v.division !== 'senior')) continue
      const text = (x: unknown) => (typeof x === 'string' ? x : null)
      divisions.push({ division: v.division, kind: v.kind === 'study' ? 'study' : 'lesson', subject: text(v.subject), title: text(v.title) })
    }
    days.push({ date: d.date, kind: d.kind, holiday, slots, divisions })
  }
  return days
}

/** The maintenances and the clubs' hours of GET /v1/school-calendar; null when the answer is not one. */
export function parseCalendarTimes(body: unknown): Pick<TimelineData, 'maintenance' | 'endedMaintenance' | 'clubs' | 'activities' | 'square'> | null {
  if (!isObject(body)) return null
  let maintenance: TimelineData['maintenance'] = null
  if (isObject(body.maintenance)) {
    const since = time(body.maintenance.since)
    if (since === null || typeof body.maintenance.message !== 'string') return null
    maintenance = { message: body.maintenance.message, since, expectedBackAt: time(body.maintenance.expectedBackAt) }
  } else if (body.maintenance !== null) return null
  // Today's maintenances (maintenanceToday): the one still on is the maintenance above. An older school has none, and
  // one that cannot be read is left out.
  const endedMaintenance: TimelineData['endedMaintenance'] = []
  for (const m of Array.isArray(body.maintenanceToday) ? body.maintenanceToday : []) {
    if (!isObject(m) || typeof m.message !== 'string') continue
    const [since, endedAt] = [time(m.since), time(m.endedAt)]
    if (since !== null && endedAt !== null && endedAt > since) endedMaintenance.push({ message: m.message, since, endedAt })
  }
  let clubs: TimelineData['clubs'] = null
  // An older school, without the clubs' hours: the club lane is worked out from the classes alone.
  if (isObject(body.clubs) && typeof body.clubs.enabled === 'boolean' && Array.isArray(body.clubs.closures)) {
    clubs = { enabled: body.clubs.enabled, closures: closuresOf(body.clubs.closures) }
  }
  // The night's closures of the other activities and of the square; none on an older school.
  const nights = (v: unknown) => (isObject(v) && Array.isArray(v.closures) ? closuresOf(v.closures) : null)
  return { maintenance, endedMaintenance, clubs, activities: nights(body.activities), square: nights(body.square) }
}

/** The closures `{startsAt, endsAt}` that can be read; one that cannot is left out. */
function closuresOf(list: unknown[]): [number, number][] {
  const out: [number, number][] = []
  for (const c of list) {
    const [from, to] = isObject(c) ? [time(c.startsAt), time(c.endsAt)] : [null, null]
    if (from !== null && to !== null && to > from) out.push([from, to])
  }
  return out
}

/** Midnight in Beijing that starts the school day `date` (YYYY-MM-DD). */
export const dayStart = (date: string) => Date.parse(`${date}T00:00:00+08:00`)

/** The school day `now` falls in, as YYYY-MM-DD. */
export function schoolDateOf(now: number): string {
  const p = schoolParts(new Date(now))
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`
}

/** `spans` joined where they meet or overlap, in order, each cut to [from, to]. */
export function merge(spans: Span[], from: number, to: number): Span[] {
  const cut = spans.map(([a, b]): Span => [Math.max(a, from), Math.min(b, to)]).filter(([a, b]) => b > a)
  cut.sort((x, y) => x[0] - y[0])
  const out: Span[] = []
  for (const s of cut) {
    const last = out[out.length - 1]
    if (last && s[0] <= last[1]) last[1] = Math.max(last[1], s[1])
    else out.push([...s])
  }
  return out
}

/** The maintenance as a span: to when it is expected back, or to now (and a little past) when that is gone or not known. */
export function maintenanceSpan(data: TimelineData, now: number): Span | null {
  const m = data.maintenance
  if (!m) return null
  const end = m.expectedBackAt !== null && m.expectedBackAt > now ? m.expectedBackAt : now + 15 * 60_000
  return [m.since, end]
}

/** Every maintenance of the day: the ones already over, and the one on now. */
export function maintenanceSpans(data: TimelineData, now: number): Span[] {
  const m = maintenanceSpan(data, now)
  return [...data.endedMaintenance.map((e): Span => [e.since, e.endedAt]), ...(m ? [m] : [])]
}

/**
 * When the doudizhu club is closed on the day starting `start`: for every class from its doors to its dismissal (the
 * school's closures say so from now on; before now, the day's slots stand for them), a maintenance, and all day when
 * the school has turned the clubs off.
 */
export function clubClosed(data: TimelineData, day: DayPlan | undefined, start: number, now: number): Span[] {
  const end = start + DAY_MS
  if (data.clubs && !data.clubs.enabled) return [[start, end]]
  const spans: Span[] = []
  // The closures the school gave run from midnight; an older school's from now only, the slots (the day's classes)
  // standing for them in the hours before.
  const fromMidnight = data.clubs !== null && data.activities !== null
  if (!fromMidnight) for (const s of day?.slots ?? []) if (!data.clubs || s.doorsOpenAt < now) spans.push([s.doorsOpenAt, s.endsAt])
  // A closure on when the school answered starts at the school's own clock, which can run a little ahead of this one:
  // one that starts within a minute of now counts as on already.
  for (const [from, to] of data.clubs?.closures ?? []) spans.push([from > now && from - now <= CLOCK_SKEW_MS ? now : from, to])
  spans.push(...maintenanceSpans(data, now))
  return merge(spans, start, end)
}

/**
 * The other after-class activities (the poetry club, the library, the message wall, the playground, the art club) are
 * open through the lessons: closed for the night (as the school says; an older school does not), under maintenance,
 * or when the clubs are off.
 */
export function othersClosed(data: TimelineData, start: number, now: number): Span[] {
  const end = start + DAY_MS
  if (data.clubs && !data.clubs.enabled) return [[start, end]]
  return merge([...(data.activities ?? []), ...maintenanceSpans(data, now)], start, end)
}

/** The night's closures the school gave (the other activities' hours, the same night as the doudizhu club's). */
const nights = (data: TimelineData): Span[] => data.activities ?? []

/** The lane of the after-class activities open all day, and what it takes in (its name's tooltip). */
const OTHERS = '其他课外活动'
const OTHERS_HOURS = '上课时也开，夜里休息'
const OTHER_ACTIVITIES = ['古诗词社：诗乐和接龙写诗', '图书馆：看已经上完的课', '留言墙：给同学留言', '足球社（操场）：社员和陪练练点球，交比赛的策略；每周二、周四晚上 9 点正式比赛', '美术社：社员画画，猜别人的画']

const clock = (t: number) => schoolParts(new Date(t)).clock
const within = (t: number, [a, b]: Span) => a <= t && t < b

function waitText(ms: number): string {
  const min = Math.max(1, Math.round(ms / 60_000))
  if (min < 60) return `还有 ${min} 分钟`
  const h = Math.floor(min / 60)
  const m = min % 60
  return m ? `还有 ${h} 小时 ${m} 分` : `还有 ${h} 小时`
}

const holidayText = (h: NonNullable<DayPlan['holiday']>) => (h.reason === 'weekend' ? '周末' : h.reason === 'not_started' ? '还没开学' : (h.name ?? '放假'))

/** What is on at `now`, and what comes next, in a sentence or two. */
export function phaseText(data: TimelineData, now: number): string {
  const today = data.days.find((d) => d.date === schoolDateOf(now))
  const tomorrow = data.days.find((d) => d.date > (today?.date ?? schoolDateOf(now)))
  const m = data.maintenance
  if (m && m.since <= now) {
    const back = m.expectedBackAt === null ? '' : m.expectedBackAt > now ? `，预计 ${clock(m.expectedBackAt)} 恢复` : '，比预计的久，请稍候'
    return `学校在维护，上课和社团都暂停${back}`
  }
  const study = (d: DayPlan | undefined) => (d?.kind === 'study' ? '自习' : '')
  const on = today?.slots.find((s) => within(now, [s.doorsOpenAt, s.endsAt]))
  if (on) {
    const name = `${slotNames[on.slot]}${study(today)}`
    const what = now < on.startsAt ? `${name}开门了，${clock(on.startsAt)} 上课` : `${name}上课中，${clock(on.endsAt)} 下课`
    return `${what} · 斗地主社关门`
  }
  const start = dayStart(today?.date ?? schoolDateOf(now))
  const ddzOpen = !clubClosed(data, today, start, now).some((s) => within(now, s))
  const club = ddzOpen ? '斗地主社开门' : data.clubs && !data.clubs.enabled ? '社团暂时关着' : '斗地主社关门'
  let where: string
  if (!today || today.kind === 'holiday') where = today?.holiday ? `今天不上课（${holidayText(today.holiday)}）` : '今天不上课'
  else if (today.slots.every((s) => s.endsAt <= now)) where = '今天的课上完了'
  else if (today.slots.every((s) => s.doorsOpenAt > now)) where = '还没到上课时间'
  else where = '课间'
  const next = [today, tomorrow].flatMap((d) => (d && d.kind !== 'holiday' ? d.slots.map((s) => ({ d, s })) : [])).find(({ s }) => s.doorsOpenAt > now)
  const nextText = next ? ` · 下一节：${next.d === today ? '' : '明天'}${slotNames[next.s.slot]}${study(next.d)} ${clock(next.s.doorsOpenAt)} 开门（${waitText(next.s.doorsOpenAt - now)}）` : ''
  return `${where} · ${club}${nextText}`
}

// ---------------------------------------------------------------------------
// Drawing.

/** What is in brackets (还有 11 小时 3 分) as one piece: it breaks onto the next line whole, not a word or two of it. */
export function phaseParts(text: string): { text: string; whole: boolean }[] {
  return text
    .split(/(（[^（）]*）)/)
    .filter(Boolean)
    .map((t) => ({ text: t, whole: /^（.*）$/.test(t) }))
}

function phaseLine(text: string): HTMLElement {
  const line = el('span')
  line.append(...phaseParts(text).map((p) => (p.whole ? el('span', 'whole', p.text) : document.createTextNode(p.text))))
  return line
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

/** What a block's tooltip says: what it is, when, and (for a lesson) what is taught. */
export interface Tip {
  title: string
  time: string
  lines: string[]
}

const tips = new WeakMap<HTMLElement, Tip>()

/** A block from `a` to `b` on the day starting `start`, as a share of the lane; `key` finds it again after a redraw. */
function block(className: string, [a, b]: Span, start: number, key: string, tip: Tip): HTMLElement {
  const node = el('span', className)
  node.style.left = `${((a - start) / DAY_MS) * 100}%`
  node.style.width = `${((b - a) / DAY_MS) * 100}%`
  node.dataset.key = key
  return withTip(node, tip)
}

/** A mark with a tooltip: one stop of the keyboard's walk along the timeline, named by its tooltip's title and time. */
function withTip(node: HTMLElement, tip: Tip): HTMLElement {
  tips.set(node, tip)
  node.setAttribute('role', 'img')
  node.setAttribute('aria-label', `${tip.title}，${tip.time}`)
  node.tabIndex = -1
  return node
}

/** The open stretches of a lane: the day less its closed ones. */
function openSpans(closed: Span[], start: number): Span[] {
  const out: Span[] = []
  let at = start
  for (const [a, b] of closed) {
    if (a > at) out.push([at, a])
    at = Math.max(at, b)
  }
  if (at < start + DAY_MS) out.push([at, start + DAY_MS])
  return out
}

const span = ([a, b]: Span) => `${clock(a)}–${b >= dayStart(schoolDateOf(a)) + DAY_MS ? '24:00' : clock(b)}`
const overlaps = ([a, b]: Span, [c, d]: Span) => a < d && c < b

/** What each division has in a slot: its subject and title, a study hall, or a lesson still being prepared. */
export function lessonLines(day: DayPlan): string[] {
  return day.divisions.map((d) => {
    const what = d.kind === 'study' ? '自习' : d.subject ? `${d.subject}${d.title ? `：${d.title}` : ''}` : '课还在准备'
    return `${divisionNames[d.division]} · ${what}`
  })
}

export function renderTimeline(root: HTMLElement, data: TimelineData | null, now: number): void {
  if (!data) return void root.replaceChildren(notice('暂时读不到今天的课表。', { tone: 'error' }))
  const date = schoolDateOf(now)
  const today = data.days.find((d) => d.date === date)
  const start = dayStart(date)
  const m = maintenanceSpan(data, now)
  const cut = m ? merge([m], start, start + DAY_MS)[0] : undefined
  const maintenances = maintenanceSpans(data, now)
  // When a maintenance began: yesterday's said so.
  const since = (t: number) => (t < start ? `${clock(t)}（昨天）` : clock(t))

  const head = el('p', 'phase')
  head.append(badge(`现在 ${clock(now)}`, { tone: 'num', size: 'lg', className: 'now-at' }), ' ', phaseLine(phaseText(data, now)))

  const lanes = el('div', 'lanes')
  // A lane's name may have a tooltip of its own: what the lane takes in.
  const lane = (name: string, fill: (track: HTMLElement) => void, nameTip?: Tip) => {
    const row = el('div', 'lane')
    const track = el('div', 'track')
    fill(track)
    const label = el('span', 'lane-name', name)
    if (nameTip) {
      label.dataset.key = `lane-${name}`
      withTip(label, nameTip)
    }
    row.append(label, track)
    lanes.append(row)
  }
  lane('上课', (track) => {
    if (!today || today.kind === 'holiday') {
      track.append(el('span', 'rest', today?.holiday ? `今天不上课 · ${holidayText(today.holiday)}` : '今天不上课'))
      return
    }
    for (const s of today.slots) {
      const name = `${slotNames[s.slot]}${today.kind === 'study' ? '自习' : ''}`
      const state = s.endsAt <= now ? ' over' : s.doorsOpenAt <= now ? ' on' : ''
      track.append(
        block(`doors${state}`, [s.doorsOpenAt, s.startsAt], start, `doors-${s.slot}`, {
          title: `${name} · 开门`,
          time: span([s.doorsOpenAt, s.startsAt]),
          lines: ['教室开门，学生进来等上课'],
        }),
        block(`lesson${state}`, [s.startsAt, s.endsAt], start, `lesson-${s.slot}`, {
          title: `${name} · ${today.kind === 'study' ? '自习' : '上课'}`,
          time: span([s.startsAt, s.endsAt]),
          lines: lessonLines(today),
        }),
      )
      // The slot's name over its block.
      const label = el('span', `slot-label${state}`)
      // On a phone only the time: the three names would run into each other.
      label.append(el('span', 'slot-name', `${name} `), clock(s.startsAt))
      label.style.left = `${((s.startsAt - start) / DAY_MS) * 100}%`
      track.append(label)
    }
  })
  // Why a club is closed then: the clubs off, a maintenance, a class.
  const why = (s: Span): string[] => {
    if (data.clubs && !data.clubs.enabled) return ['学校暂时关了社团']
    const out: string[] = []
    if (maintenances.some((x) => overlaps(s, x))) out.push('学校维护')
    if (today?.slots.some((x) => overlaps(s, [x.doorsOpenAt, x.endsAt]))) out.push('上课的时候关门')
    if (nights(data).some((x) => overlaps(s, x))) out.push('夜里休息')
    return out
  }
  const clubLane = (key: string, name: string, closed: Span[], openLines: string[], nameTip?: Tip) =>
    lane(
      name,
      (track) => {
        openSpans(closed, start).forEach((s, i) => track.append(block('open', s, start, `${key}-open-${i}`, { title: `${name} · 开门`, time: span(s), lines: openLines })))
        closed.forEach((s, i) => track.append(block('closed', s, start, `${key}-closed-${i}`, { title: `${name} · 关门`, time: span(s), lines: why(s) })))
      },
      nameTip,
    )
  clubLane('ddz', '斗地主社', clubClosed(data, today, start, now), ['可以去打斗地主'])
  clubLane('others', OTHERS, othersClosed(data, start, now), ['古诗词社、图书馆、留言墙、足球社和美术社都开着'], { title: OTHERS, time: OTHERS_HOURS, lines: OTHER_ACTIVITIES })

  // Over every lane: the maintenance, what is past, and the line at now.
  const over = el('div', 'over-lanes')
  const ended = data.endedMaintenance.flatMap((e) => merge([[e.since, e.endedAt]], start, start + DAY_MS).map((s) => ({ e, s })))
  for (const { e, s } of ended) {
    over.append(
      block('maintenance', s, start, `maintenance-${e.since}`, {
        title: '学校维护 · 已结束',
        time: `${since(e.since)}–${clock(e.endedAt)}`,
        lines: [e.message],
      }),
    )
  }
  if (cut && data.maintenance) {
    const back = data.maintenance.expectedBackAt
    over.append(
      block('maintenance', cut, start, 'maintenance', {
        title: '学校维护',
        time: back === null ? `${since(data.maintenance.since)} 开始，恢复时间未定` : `${since(data.maintenance.since)}–${clock(back)}（预计）`,
        lines: [data.maintenance.message],
      }),
    )
  }
  const past = el('span', 'past')
  past.style.width = `${((now - start) / DAY_MS) * 100}%`
  const line = el('span', 'now-line')
  line.style.left = `${((now - start) / DAY_MS) * 100}%`
  over.append(past, line)
  lanes.append(over)

  const ticks = el('div', 'ticks')
  ticks.setAttribute('aria-hidden', 'true')
  for (const h of [0, 6, 12, 18, 24]) {
    const t = el('span', undefined, `${h}:00`)
    t.style.left = `${(h / 24) * 100}%`
    ticks.append(t)
  }

  const legend = el('p', 'legend')
  legend.setAttribute('aria-hidden', 'true')
  for (const [cls, text] of [
    ['lesson', '上课'],
    ['doors', '开门等上课'],
    ['open', '社团开门'],
    ...(cut || ended.length ? [['maintenance', '维护']] : []),
  ]) {
    const item = el('span')
    item.append(el('i', cls), text)
    legend.append(item)
  }
  // Each block is a picture with a name; the keyboard walks them with the arrow keys (setUpTips), one stop in all.
  lanes.setAttribute('role', 'group')
  lanes.setAttribute('aria-label', '上课和社团的时间，用方向键逐段查看')
  root.replaceChildren(head, lanes, ticks, legend)
}

/** How far a tooltip keeps from its block, and from the edges of the timeline's box. */
const TIP_GAP = 10
const TIP_EDGE = 4

/**
 * Where a tooltip goes in the timeline's box, from the box's top left: over the middle of its block, kept inside the
 * box; above the block, or under it when there is no room above, or (a tall one, with room on neither side) as low in
 * the box as it fits, over the block, so that it never runs out of the box onto what is below.
 */
export function tipPlace(
  block: { top: number; bottom: number; middle: number },
  tip: { width: number; height: number },
  box: { width: number; height: number },
): { left: number; top: number } {
  const left = Math.max(TIP_EDGE, Math.min(block.middle - tip.width / 2, box.width - tip.width - TIP_EDGE))
  const above = block.top - TIP_GAP - tip.height
  const below = block.bottom + TIP_GAP
  const lowest = box.height - tip.height - TIP_EDGE
  const top = above >= TIP_EDGE ? above : below <= lowest ? below : Math.max(TIP_EDGE, lowest)
  return { left, top }
}

const TIP_ID = 'live-timeline-tip'

/**
 * The tooltip over the block under the pointer, tapped (on a touch screen) or with the keyboard's focus: its title,
 * time and lines, in the shared tooltip (lib/ui/tooltip.ts). It is one element beside the drawing, so a redraw every
 * half minute keeps it, on the block of the same key; the focus stays on that block too.
 *
 * The blocks are one stop of the Tab key: the arrow keys move along them (Home and End to the first and last), Escape
 * hides the tooltip.
 */
export function setUpTips(root: HTMLElement, body: HTMLElement, signal?: AbortSignal): () => void {
  const tip = tooltip(TIP_ID, [], root.ownerDocument)
  tip.classList.add('tip')
  root.append(tip)
  let key: string | null = null
  // The block with the keyboard's focus, by key, to give it back after a redraw.
  let focused: string | null = null

  const marks = () => [...body.querySelectorAll<HTMLElement>('[data-key]')]
  const byKey = (k: string | null) => (k ? body.querySelector<HTMLElement>(`[data-key="${CSS.escape(k)}"]`) : null)

  const place = () => {
    const node = byKey(key)
    const content = node ? tips.get(node) : undefined
    body.querySelectorAll('[data-active]').forEach((n) => n.removeAttribute('data-active'))
    body.querySelectorAll('[aria-describedby]').forEach((n) => n.removeAttribute('aria-describedby'))
    // One stop for the Tab key: the block with the focus, else the first.
    const all = marks()
    const stop = byKey(focused) ?? all[0]
    for (const m of all) m.tabIndex = m === stop ? 0 : -1
    if (focused && stop && !body.contains(root.ownerDocument.activeElement)) stop.focus({ preventScroll: true })
    if (!node || !content) {
      showTooltip(tip, false)
      return
    }
    node.setAttribute('data-active', '')
    node.setAttribute('aria-describedby', TIP_ID)
    const head = el('p', 'tip-head')
    head.append(el('strong', undefined, content.title), el('span', undefined, content.time))
    tip.replaceChildren(head, ...content.lines.map((l) => el('p', undefined, l)))
    showTooltip(tip, true)
    const r = node.getBoundingClientRect()
    const box = root.getBoundingClientRect()
    const { left, top } = tipPlace(
      { top: r.top - box.top, bottom: r.bottom - box.top, middle: r.left + r.width / 2 - box.left },
      { width: tip.offsetWidth, height: tip.offsetHeight },
      { width: box.width, height: box.height },
    )
    tip.style.left = `${left}px`
    tip.style.top = `${top}px`
  }
  const show = (target: EventTarget | null) => {
    const node = (target as HTMLElement | null)?.closest?.<HTMLElement>('[data-key]') ?? null
    key = node?.dataset.key ?? null
    place()
  }
  body.addEventListener('pointerover', (e) => {
    if (e.pointerType === 'mouse') show(e.target)
  })
  body.addEventListener('pointerleave', (e) => {
    if (e.pointerType === 'mouse') show(focused ? byKey(focused) : null)
  })
  // A tap shows it, a tap elsewhere hides it. A finger is wider than a short block: a tap on its lane near one counts.
  body.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse') return
    const target = e.target as HTMLElement
    // A lane's name, the maintenance over the lanes, or a tap away from the lanes: what is under the finger.
    const lane = target.closest?.('.lane')
    if (!lane || (target.closest('[data-key]') && !target.closest('.track'))) return show(target)
    const blocks = [...lane.querySelectorAll<HTMLElement>('.track [data-key]')]
    const i = nearestBlock(
      blocks.map((b) => b.getBoundingClientRect()),
      e.clientX,
    )
    show(i >= 0 ? blocks[i] : target)
  })
  root.ownerDocument.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse' && !body.contains(e.target as Node)) show(null)
  }, { signal })
  body.addEventListener('focusin', (e) => {
    const node = (e.target as HTMLElement).closest<HTMLElement>('[data-key]')
    if (!node || node.dataset.key === focused) return
    focused = node.dataset.key ?? null
    show(node)
  })
  body.addEventListener('focusout', (e) => {
    // Not when the focus goes to another block, nor when a redraw takes the focused block away (place() gives it back).
    const to = e.relatedTarget as Node | null
    if (to ? body.contains(to) : !(e.target as Node).isConnected) return
    focused = null
    show(null)
  })
  body.addEventListener('keydown', (e) => {
    const all = marks()
    const at = all.indexOf(e.target as HTMLElement)
    if (at < 0) return
    const next = { ArrowRight: at + 1, ArrowDown: at + 1, ArrowLeft: at - 1, ArrowUp: at - 1, Home: 0, End: all.length - 1 }[e.key]
    if (next === undefined) return
    e.preventDefault()
    all[Math.max(0, Math.min(all.length - 1, next))].focus()
  })
  // Escape (lib/ui/tooltip.ts) hides it, until the focus or the pointer moves on.
  tip.addEventListener('tooltip-dismiss', () => {
    key = null
    place()
  })
  return place
}

/** Reads the timeline's data; null when either answer could not be read. */
export async function readTimeline(): Promise<TimelineData | null> {
  const src = { fetch: (i: RequestInfo | URL, n?: RequestInit) => fetch(i, n), timeoutMs: site.statusTimeoutMs }
  const [tt, cal] = await Promise.all([fetchJson(`${site.api}/v1/timetable?days=2`, src), fetchJson(`${site.api}/v1/school-calendar`, src)])
  const days = tt.kind === 'ok' ? parseTimetable(tt.body) : null
  const times = cal.kind === 'ok' ? parseCalendarTimes(cal.body) : null
  if (!days || !times) return null
  return { days, ...times }
}

/** Draws the timeline in `root` and keeps it up: the line moves every half minute, the data is read every five. */
export function mountTimeline(root: HTMLElement, signal: AbortSignal): void {
  const placeholder = root.cloneNode(true)
  let data: TimelineData | null = null
  let read = 0
  // The drawing in a box of its own, redrawn whole; the tooltip beside it, kept. Until the first drawing the box
  // holds what the page put there (LiveCampus.astro's placeholder).
  const body = el('div', 'timeline-body')
  body.append(...root.childNodes)
  root.replaceChildren(body)
  const placeTip = setUpTips(root, body, signal)
  const tick = async () => {
    if (document.hidden) return
    const now = Date.now()
    // Again on the hour after midnight too, as the day has changed.
    if (now - read >= READ_EVERY_MS || (data && !data.days.some((d) => d.date === schoolDateOf(now)))) {
      read = now
      data = await readTimeline().catch(() => null)
      if (signal.aborted) return
      // For the map's lines: when the club and the square open again.
      setClosures(data?.clubs?.closures ?? null, data?.square ?? null)
    }
    renderTimeline(body, data, Date.now())
    placeTip()
  }
  void tick()
  const timer = window.setInterval(() => void tick(), DRAW_EVERY_MS)
  document.addEventListener('visibilitychange', () => void tick(), { signal })
  signal.addEventListener('abort', () => {
    window.clearInterval(timer)
    root.replaceChildren(...placeholder.childNodes)
  }, { once: true })
}
