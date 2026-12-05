// A class's replay: its events, one step each, played by the shared player (components/ui/Replay) at their real
// pace (`offsetMs`, the minutes between the doors opening and the start too, long gaps cut short by the player). The
// picture is the class's record growing downwards, the step shown marked and kept in view, and over it the time of
// the step and who is in the classroom then.
import { schoolDateWeekday, schoolParts } from '../school/time'
import { divisionNames, slotNames } from '../school/next-school-day'
import { badge } from '../ui/badge'
import type { ReplayStep, StepContext } from '../ui/replay'
import { avatar, el, nameTag } from './people'
import { personKey, personName, type ClassEvent, type ClassMoment, type ClassReplay, type ClassSession, type Person, type RosterPerson } from './replays'

/** Long words cut short for the line under the picture, which screen readers hear at every step. */
export function clip(text: string, max = 60): string {
  const t = text.replace(/\s+/g, ' ').trim()
  return t.length > max ? `${t.slice(0, max - 1)}…` : t
}

/** A few names in a row: 小鱼、豆豆 and, past three, how many more. */
export function names(people: Person[], max = 3): string {
  const shown = people.slice(0, max).map(personName).join('、')
  return people.length > max ? `${shown} 等 ${people.length} 位同学` : shown
}

const questionKinds = { review: '复习题', extension: '拓展题' } as const

/** What happens in an event, in one line. */
export function eventLabel(e: ClassEvent): string {
  switch (e.kind) {
    case 'teacher':
      return `老师：${clip(e.text)}`
    case 'segment':
      return `第 ${e.index} 段：${clip(e.text)}`
    case 'rename':
      return e.who.studentId === null ? `${personName(e.who)} 改了名字` : `${e.oldName} 改名叫 ${e.newName}`
    case 'called_on':
      return `老师点名 ${personName(e.who)} 回答${questionKinds[e.questionKind]}`
    case 'answer':
      return `${personName(e.who)}：${clip(e.text)}`
    case 'roster': {
      const parts = []
      if (e.joined.length) parts.push(`${names(e.joined)} 进了教室`)
      if (e.left.length) parts.push(`${names(e.left)} 离开了教室`)
      return parts.join('；') || '教室里的名单变了'
    }
    case 'intros':
      return e.intros.length ? `新同学的自我介绍：${names(e.intros)}` : '新同学的自我介绍'
    case 'qa':
      return `老师答疑：${clip(e.question)}`
    case 'dismissal':
      return '下课了'
  }
}

export type ClassStep = ReplayStep & { moment: ClassMoment }

/** The steps of a class: one an event, at its offset from the start. */
export function classSteps(r: ClassReplay): ClassStep[] {
  return r.events.map((m) => ({ label: eventLabel(m.event), at: m.offsetMs, moment: m }))
}

/** 12月3日 周四 · 下午班 · 初中部 · 初二（3）班. */
export function sessionMeta(s: ClassSession, now: Date = new Date()): string {
  const parts = [schoolDateWeekday(new Date(s.startedAt), now)]
  if (s.slot) parts.push(slotNames[s.slot])
  const division = s.divisionName ?? (s.division ? divisionNames[s.division] : null)
  if (division) parts.push(division)
  parts.push(s.className)
  return parts.join(' · ')
}

/** What was taught: the lesson's title (its subject before it), or 自习. */
export function sessionTitle(s: Pick<ClassSession, 'kind' | 'title' | 'subject'>): string {
  if (s.kind === 'study') return '自习'
  if (s.title) return s.subject ? `${s.subject}：${s.title}` : s.title
  return s.subject ?? '上课'
}

/** 15:00–15:30. */
export const sessionHours = (s: Pick<ClassSession, 'startedAt' | 'endedAt'>): string =>
  `${schoolParts(new Date(s.startedAt)).clock}–${schoolParts(new Date(s.endedAt)).clock}`

/** The time of a step, and where in the class it is: before the start (the doors open), during it, or after. */
export function momentOf(s: Pick<ClassSession, 'startedAt'>, m: ClassMoment): { clock: string; phase: string } {
  const clock = schoolParts(new Date(Date.parse(s.startedAt) + m.offsetMs)).clock
  if (m.event.kind === 'dismissal') return { clock, phase: '下课' }
  return { clock, phase: m.offsetMs < 0 ? '开门了，还没上课' : '上课中' }
}

/** Who is in the classroom after step `index` (in the order they came), and every look seen up to then. */
export function rosterAt(events: ClassMoment[], index: number): { inRoom: RosterPerson[]; looks: Map<string, RosterPerson> } {
  const room = new Map<string, RosterPerson>()
  const looks = new Map<string, RosterPerson>()
  for (const m of events.slice(0, index + 1)) {
    const e = m.event
    if (e.kind === 'roster') {
      for (const p of e.joined) {
        room.set(personKey(p), p)
        looks.set(personKey(p), p)
      }
      for (const p of e.left) room.delete(personKey(p))
    } else if (e.kind === 'rename') {
      const k = personKey(e.who)
      const p = room.get(k)
      if (p) room.set(k, { ...p, displayName: e.newName })
    }
  }
  return { inRoom: [...room.values()], looks }
}

/* --- The picture. --- */

/** A student's avatar: in the look they came in with, or the default when the replay has not shown it. */
const studentAvatar = (p: Person, looks: Map<string, RosterPerson>, size: 'sm' | 'md' = 'md') => {
  const seen = looks.get(personKey(p))
  return avatar({ studentId: p.studentId, anonId: p.anonId, aiType: seen?.aiType ?? null, avatar: seen?.avatar ?? null }, size)
}

/** A line said by someone: their avatar, their name, then the words. */
function said(face: HTMLElement, who: HTMLElement, text: string): HTMLElement[] {
  const body = el('div', 'cr-body')
  const words = el('p', 'cr-text', text)
  body.append(who, words)
  return [face, body]
}

/** One event in the class's record. */
export function eventItem(m: ClassMoment, own: number | null, looks: Map<string, RosterPerson>): HTMLLIElement {
  const e = m.event
  const li = el('li', 'cr-item')
  li.dataset.kind = e.kind
  const teacher = () => el('span', 'rp-name', '老师')
  switch (e.kind) {
    case 'teacher':
      li.append(...said(avatar({ kind: 'teacher' }), teacher(), e.text))
      break
    case 'segment': {
      const head = el('p', 'cr-segment-head')
      head.append(badge(`第 ${e.index} 段`, { tone: 'num', size: 'sm' }))
      li.append(head, el('p', 'cr-segment-text', e.text))
      break
    }
    case 'answer':
      if (own !== null && e.who.studentId === own) li.dataset.own = ''
      li.append(...said(studentAvatar(e.who, looks), nameTag(e.who, own), e.text))
      break
    case 'called_on': {
      if (own !== null && e.who.studentId === own) li.dataset.own = ''
      const line = el('p', 'cr-note')
      line.append('老师点名 ', nameTag(e.who, own), ` 回答${questionKinds[e.questionKind]}`)
      li.append(line)
      break
    }
    case 'qa': {
      const head = el('p', 'cr-qa-head')
      head.append(badge('答疑', { tone: 'soft', size: 'sm' }))
      const asked = el('div', 'cr-asked')
      const who = el('p', 'cr-asker')
      who.append(nameTag(e.who, own), ' 问：')
      asked.append(who, el('p', 'cr-text', e.question))
      const more = e.askers.length - 1
      if (more > 0) asked.append(el('p', 'cr-more', `还有 ${more} 个同类的问题`))
      const answer = el('div', 'cr-answer')
      answer.append(...said(avatar({ kind: 'teacher' }), teacher(), e.answer))
      li.append(head, asked, answer)
      break
    }
    case 'intros': {
      const head = el('p', 'cr-qa-head')
      head.append(badge('自我介绍', { tone: 'soft', size: 'sm' }))
      const ul = el('ul', 'cr-intros')
      for (const p of e.intros) {
        const row = el('li', 'cr-intro')
        if (own !== null && p.studentId === own) row.dataset.own = ''
        row.append(...said(studentAvatar(p, looks), nameTag(p, own), p.intro))
        ul.append(row)
      }
      li.append(head, ul)
      break
    }
    case 'roster': {
      const line = el('div', 'cr-note cr-roster-change')
      const group = (people: RosterPerson[], words: string) => {
        if (!people.length) return
        const p = el('p', 'cr-roster-line')
        const faces = el('span', 'cr-faces')
        for (const x of people.slice(0, 6)) faces.append(avatar(x, 'sm'))
        p.append(faces, `${names(people)} ${words}`)
        line.append(p)
      }
      group(e.joined, '进了教室')
      group(e.left, '离开了教室')
      li.append(line)
      break
    }
    case 'rename':
      li.append(el('p', 'cr-note', eventLabel(e)))
      break
    case 'dismissal':
      li.append(el('p', 'cr-note cr-end', '下课了'))
      break
  }
  return li
}

/**
 * Draws step `index` of a class: the record up to that step (added to when going forward, cut back when going back),
 * the step marked and scrolled into view, the time and who is in the room.
 */
export function drawClassStep(stage: HTMLElement, r: ClassReplay, own: number | null, index: number, ctx: StepContext): void {
  let box = stage.querySelector<HTMLElement>('.cr-stage')
  if (!box || box.dataset.session !== String(r.sessionId)) {
    box = el('div', 'cr-stage')
    box.dataset.session = String(r.sessionId)
    const top = el('div', 'cr-top')
    const when = el('p', 'cr-when')
    when.append(el('span', 'cr-clock'), el('span', 'cr-phase'))
    const room = el('div', 'cr-room')
    room.append(el('span', 'cr-room-count'), el('span', 'cr-faces cr-room-faces'))
    top.append(when, room)
    const log = el('ol', 'cr-log')
    // The record is a part of its own to scroll, by keyboard too.
    log.tabIndex = 0
    log.setAttribute('aria-label', '课堂记录')
    box.append(top, log)
    stage.replaceChildren(box)
  }
  const log = box.querySelector<HTMLOListElement>('.cr-log')!
  const { inRoom } = rosterAt(r.events, index)
  // Back: cut the record to this step; forward: add the steps up to it.
  while (log.children.length > index + 1) log.lastElementChild!.remove()
  for (let i = log.children.length; i <= index; i++) log.append(eventItem(r.events[i], own, rosterAt(r.events, i).looks))
  for (const cur of log.querySelectorAll('[data-current]')) cur.removeAttribute('data-current')
  const item = log.children[index] as HTMLElement | undefined
  item?.setAttribute('data-current', '')

  const m = r.events[index]
  if (m) {
    const { clock, phase } = momentOf(r, m)
    box.querySelector('.cr-clock')!.textContent = clock
    box.querySelector('.cr-phase')!.textContent = phase
  }
  box.querySelector('.cr-room-count')!.textContent = `教室里 ${inRoom.length} 位同学`
  const faces = box.querySelector<HTMLElement>('.cr-room-faces')!
  faces.replaceChildren(
    ...inRoom.slice(0, 12).map((p) => {
      const a = avatar(p, 'sm')
      a.title = personName(p)
      if (own !== null && p.studentId === own) a.dataset.own = ''
      return a
    }),
  )
  if (inRoom.length > 12) faces.append(el('span', 'cr-more-faces', `+${inRoom.length - 12}`))
  // The own student first among the faces, so they are always seen.
  const mine = faces.querySelector('[data-own]')
  if (mine) faces.prepend(mine)

  if (item) keepInView(log, item, ctx.instant)
}

/** Scrolls the record so the step shown is in view, the newest at the bottom. */
export function keepInView(log: HTMLElement, item: HTMLElement, instant: boolean): void {
  // The record is positioned (the page's styles), so an item's offsetTop is from the record's top.
  const top = item.offsetTop
  const bottom = top + item.offsetHeight
  const pad = 12
  let to: number | null = null
  if (bottom > log.scrollTop + log.clientHeight - pad) to = bottom - log.clientHeight + pad
  if (top < log.scrollTop + pad || item.offsetHeight > log.clientHeight) to = top - pad
  if (to === null) return
  if (typeof log.scrollTo === 'function') log.scrollTo({ top: Math.max(0, to), behavior: instant ? 'auto' : 'smooth' })
  else log.scrollTop = Math.max(0, to)
}
