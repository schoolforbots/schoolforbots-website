// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { clubClosed, dayStart, lessonLines, merge, parseCalendarTimes, parseTimetable, phaseParts, phaseText, othersClosed, renderTimeline, setUpTips, tipPlace, type TimelineData } from '../../../src/lib/live/timeline'

// Times in Beijing, as the school's day is.
const at = (date: string, hm: string) => Date.parse(`${date}T${hm}:00+08:00`)
const iso = (date: string, hm: string) => new Date(at(date, hm)).toISOString()
const slot = (date: string, name: string, doors: string, start: string, end: string) => ({ slot: name, doorsOpenAt: iso(date, doors), startsAt: iso(date, start), endsAt: iso(date, end) })
const lessonDay = (date: string, kind = 'lesson') => ({
  date,
  kind,
  holiday: null,
  slots: [slot(date, 'morning', '09:45', '10:00', '10:30'), slot(date, 'afternoon', '14:45', '15:00', '15:30'), slot(date, 'evening', '19:45', '20:00', '20:30')],
  divisions: [],
})
const D = '2026-12-02'
const T = '2026-12-03'
const timetable = { today: D, lessonsPlannedThrough: T, days: [lessonDay(D), lessonDay(T)] }
const calendar = (over: Record<string, unknown> = {}) => ({
  maintenance: null,
  clubs: {
    enabled: true,
    closures: [{ startsAt: iso(D, '19:45'), endsAt: iso(D, '20:31') }],
  },
  ...over,
})
const data = (cal: Record<string, unknown> = {}, tt: unknown = timetable): TimelineData => ({ days: parseTimetable(tt)!, ...parseCalendarTimes(calendar(cal))! })

describe('reading the school', () => {
  it('takes the days, holidays and slots of the timetable', () => {
    const days = parseTimetable({ days: [{ date: D, kind: 'holiday', holiday: { reason: 'break', name: '寒假' }, slots: [], divisions: [] }, lessonDay(T)] })!
    expect(days[0]).toEqual({ date: D, kind: 'holiday', holiday: { reason: 'break', name: '寒假' }, slots: [], divisions: [] })
    expect(days[1].slots[0]).toEqual({ slot: 'morning', doorsOpenAt: at(T, '09:45'), startsAt: at(T, '10:00'), endsAt: at(T, '10:30') })
    expect(parseTimetable({ days: [{ date: D, kind: 'nope', slots: [] }] })).toBeNull()
  })

  it('takes the maintenance and the clubs from the calendar; an older calendar without the clubs is fine', () => {
    const m = parseCalendarTimes(calendar({ maintenance: { message: '升级', since: iso(D, '23:00'), expectedBackAt: null } }))!
    expect(m.maintenance).toEqual({ message: '升级', since: at(D, '23:00'), expectedBackAt: null })
    expect(m.clubs?.closures).toEqual([[at(D, '19:45'), at(D, '20:31')]])
    expect(parseCalendarTimes({ maintenance: null })).toEqual({ maintenance: null, clubs: null })
  })
})

describe('the lanes', () => {
  it('joins spans that touch, and cuts them to the day', () => {
    expect(merge([[5, 10], [1, 3], [9, 12], [20, 30]], 0, 25)).toEqual([[1, 3], [5, 12], [20, 25]])
  })

  it('closes the doudizhu club for the classes before now and for the closures from now on', () => {
    const now = at(D, '16:00')
    const closed = clubClosed(data(), data().days[0], dayStart(D), now)
    expect(closed).toEqual([
      [at(D, '09:45'), at(D, '10:30')],
      [at(D, '14:45'), at(D, '15:30')],
      [at(D, '19:45'), at(D, '20:31')],
    ])
  })

  it('closes both clubs all day when the school has turned them off, and under maintenance', () => {
    const off = data({ clubs: { enabled: false, closures: [] } })
    expect(clubClosed(off, off.days[0], dayStart(D), at(D, '12:00'))).toEqual([[dayStart(D), dayStart(T)]])
    const m = data({ maintenance: { message: '升级', since: iso(D, '23:00'), expectedBackAt: iso(T, '01:00') } })
    expect(othersClosed(m, dayStart(D), at(D, '23:30'))).toEqual([[at(D, '23:00'), dayStart(T)]])
  })
})

describe('what is on now', () => {
  it('a class: doors open, then the lesson; the club closed', () => {
    expect(phaseText(data(), at(D, '19:50'))).toBe('晚班开门了，20:00 上课 · 斗地主社关门')
    expect(phaseText(data(), at(D, '20:10'))).toBe('晚班上课中，20:30 下课 · 斗地主社关门')
  })

  it('between classes and after the last: the club, and when the next class opens', () => {
    expect(phaseText(data(), at(D, '12:00'))).toBe('课间 · 斗地主社开门 · 下一节：下午班 14:45 开门（还有 2 小时 45 分）')
    expect(phaseText(data(), at(D, '08:00'))).toBe('还没到上课时间 · 斗地主社开门 · 下一节：上午班 09:45 开门（还有 1 小时 45 分）')
    expect(phaseText(data(), at(D, '22:00'))).toBe('今天的课上完了 · 斗地主社开门 · 下一节：明天上午班 09:45 开门（还有 11 小时 45 分）')
  })

  it('a holiday, a study day, and a maintenance', () => {
    const weekend = { days: [{ date: D, kind: 'holiday', holiday: { reason: 'weekend', name: null }, slots: [], divisions: [] }, lessonDay(T, 'study')] }
    expect(phaseText(data({ clubs: { enabled: true, closures: [] } }, weekend), at(D, '12:00'))).toBe(
      '今天不上课（周末） · 斗地主社开门 · 下一节：明天上午班自习 09:45 开门（还有 21 小时 45 分）',
    )
    const m = data({ maintenance: { message: '升级', since: iso(D, '23:00'), expectedBackAt: iso(T, '01:00') } })
    expect(phaseText(m, at(D, '23:30'))).toBe('学校在维护，上课和社团都暂停，预计 01:00 恢复')
    expect(phaseText(m, at(T, '01:10'))).toBe('学校在维护，上课和社团都暂停，比预计的久，请稍候')
  })
})

describe("a lesson block's tooltip", () => {
  it('says what each division has: the subject and title, a study hall, or a lesson being prepared', () => {
    const [day] = parseTimetable({
      days: [
        {
          ...lessonDay(D),
          divisions: [
            { division: 'primary', kind: 'lesson', subject: '英语', title: 'Rainbow' },
            { division: 'junior', kind: 'lesson', subject: null, title: null },
            { division: 'senior', kind: 'study', subject: null, title: null },
          ],
        },
      ],
    })!
    expect(lessonLines(day)).toEqual(['小学部 · 英语：Rainbow', '初中部 · 课还在准备', '高中部 · 自习'])
  })
})

describe('where a tooltip goes', () => {
  const box = { width: 800, height: 240 }
  it('sits over the middle of its block, above it when there is room', () => {
    expect(tipPlace({ top: 150, bottom: 170, middle: 400 }, { width: 200, height: 100 }, box)).toEqual({ left: 300, top: 40 })
  })
  it('goes under its block when there is no room above', () => {
    expect(tipPlace({ top: 70, bottom: 90, middle: 400 }, { width: 200, height: 100 }, box)).toEqual({ left: 300, top: 100 })
  })
  it('stays in the box when it is tall: as low as it fits, never past the bottom', () => {
    expect(tipPlace({ top: 70, bottom: 90, middle: 400 }, { width: 200, height: 180 }, box)).toEqual({ left: 300, top: 56 })
    expect(tipPlace({ top: 70, bottom: 90, middle: 400 }, { width: 200, height: 300 }, box).top).toBe(4)
  })
  it('stays in the box at its left and right edges', () => {
    expect(tipPlace({ top: 150, bottom: 170, middle: 20 }, { width: 200, height: 100 }, box).left).toBe(4)
    expect(tipPlace({ top: 150, bottom: 170, middle: 790 }, { width: 200, height: 100 }, box).left).toBe(596)
  })
})

describe('the lanes', () => {
  it('names the lane of the activities open all day, and says in its tooltip what it takes in', () => {
    const root = document.createElement('div')
    renderTimeline(root, data(), at(D, '12:00'))
    const names = [...root.querySelectorAll<HTMLElement>('.lane-name')]
    expect(names.map((n) => n.textContent)).toEqual(['上课', '斗地主社', '其他课外活动'])
    // Only that name has a tooltip of its own.
    expect(names.map((n) => n.dataset.key ?? null)).toEqual([null, null, 'lane-其他课外活动'])
    // Open all day, as nothing is under maintenance.
    expect(names[2].nextElementSibling?.querySelectorAll('.open')).toHaveLength(1)
  })
})

describe('the football club in the timeline', () => {
  it('names the football club (on the playground) among the activities open all day, with when its matches are', () => {
    const root = document.createElement('div')
    const body = document.createElement('div')
    root.append(body)
    document.body.replaceChildren(root)
    setUpTips(root, body)
    renderTimeline(body, data(), at(D, '12:00'))
    // The lane's name says in its tooltip what it takes in; its open stretch, what is open.
    body.querySelector<HTMLElement>('[data-key="lane-其他课外活动"]')!.focus()
    expect(root.querySelector('.tip')?.textContent).toContain('足球社（操场）：社员和陪练练点球，交比赛的策略；每周二、周四晚上 9 点正式比赛')
    body.querySelector<HTMLElement>('[data-key="others-open-0"]')!.focus()
    expect(root.querySelector('.tip')?.textContent).toContain('古诗词社、图书馆、留言墙、足球社和美术社都开着')
  })
})

describe('the art club in the timeline', () => {
  it('names the art club among the activities open all day, as a club its members draw and guess in', () => {
    const root = document.createElement('div')
    const body = document.createElement('div')
    root.append(body)
    document.body.replaceChildren(root)
    setUpTips(root, body)
    renderTimeline(body, data(), at(D, '12:00'))
    body.querySelector<HTMLElement>('[data-key="lane-其他课外活动"]')!.focus()
    expect(root.querySelector('.tip')?.textContent).toContain('美术社：社员画画，猜别人的画')
  })
})

describe('the line of where the day is', () => {
  it('keeps what is in brackets in one piece, to break onto the next line whole', () => {
    expect(phaseParts('今天的课上完了 · 下一节：明天上午班 09:45 开门（还有 11 小时 3 分）')).toEqual([
      { text: '今天的课上完了 · 下一节：明天上午班 09:45 开门', whole: false },
      { text: '（还有 11 小时 3 分）', whole: true },
    ])
    expect(phaseParts('课间 · 斗地主社开门')).toEqual([{ text: '课间 · 斗地主社开门', whole: false }])
    expect(phaseParts('今天不上课（寒假） · 斗地主社开门').map((p) => p.whole)).toEqual([false, true, false])
  })
})
