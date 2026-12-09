// Adapted from schoolforbots/schoolforbots-plugin-dsh src/dsh/replay-page.ts (MIT).
//
// A class's replay: its events, one step each (a batch of new students' introductions one step per student, as the
// DSH plugin plays them), played by the shared player (components/ui/Replay) at their real pace (`offsetMs`, the
// minutes between the doors opening and the start too, long gaps cut short by the player).
//
// The picture is the classroom the plugin draws: the blackboard with the lesson on it and the teacher at the podium
// at the top (kept in view while the seats scroll), the class's seats under them, the own student first. Who speaks
// has a bubble by them and lights up; the student the teacher calls on is marked; a new student introducing
// themselves walks up beside the teacher, leaving their seat empty; a student not in the room is faded. Beside the
// picture (under it on a phone) is the class's record: the time and who is in the room, the parts of the class to
// jump to, and every event, the one shown marked and kept in view, each with its time to jump to it.
//
// The picture keeps its size from step to step (class-room.css): the classroom is a fixed height, the row with the
// teacher too, and what anyone says is cut to a few lines there (all of it is in the record). A full class has its
// seats smaller (`CROWD`) and scrolls under the blackboard; whoever speaks or is called on is scrolled into view, and
// the own student (in the first seat) when nobody is. A question many asked lights up the first few who asked
// (`LIT_ASKERS`), the rest as +N; the record lists them all, folded.
import { schoolDateWeekday, schoolParts } from '../school/time'
import { divisionNames, slotNames } from '../school/next-school-day'
import { badge } from '../ui/badge'
import { button, buttonAttrs } from '../ui/button'
import type { ReplayStep, StepContext } from '../ui/replay'
import { avatar, el, nameTag, personInput, personText } from './people'
import { splitStudentName, studentName } from '../ui/student-name'
import { personKey, type ClassEvent, type ClassMoment, type ClassReplay, type ClassSession, type Intro, type Person, type RosterPerson } from './replays'

/** Long words cut short for the line under the picture, which screen readers hear at every step. */
export function clip(text: string, max = 60): string {
  const t = text.replace(/\s+/g, ' ').trim()
  return t.length > max ? `${t.slice(0, max - 1)}…` : t
}

/** A few names in a row: 小鱼、豆豆 and, past three, how many more. */
export function names(people: Person[], max = 3): string {
  const shown = people.slice(0, max).map(personText).join('、')
  return people.length > max ? `${shown} 等 ${people.length} 位同学` : shown
}

const questionKinds = { review: '复习题', extension: '拓展题' } as const

/** From this many seats on, the seats are drawn smaller (class-room.css), so more of a full class is in view. */
export const CROWD = 30

/** How many of the others who asked a question are marked in the classroom; the rest are counted (+N). */
export const LIT_ASKERS = 3

/** The others who asked the same question as the first one: each student once, in the order they asked. */
export function otherAskers(e: Extract<ClassEvent, { kind: 'qa' }>): Person[] {
  const first = personKey(e.who)
  const seen = new Set([first])
  const out: Person[] = []
  for (const a of e.askers) {
    const k = personKey(a)
    if (seen.has(k)) continue
    seen.add(k)
    out.push(a)
  }
  return out
}

/** What happens in an event, in one line. */
export function eventLabel(e: ClassEvent): string {
  switch (e.kind) {
    case 'teacher':
      return `老师：${clip(e.text)}`
    case 'segment':
      return `第 ${e.index} 段：${clip(e.text)}`
    case 'rename': {
      // The school may send both names with the number on them (阿杰家的小鱼 #0037) or without: the number once, after
      // the new name, as everywhere else.
      const now = personText({ ...e.who, displayName: e.newName })
      const was = splitStudentName(e.oldName).name
      return was === splitStudentName(e.newName).name ? `${now} 改了名字` : `${was} 改名叫 ${now}`
    }
    case 'called_on':
      return e.question ? `老师点名 ${personText(e.who)}：${clip(e.question)}` : `老师点名 ${personText(e.who)} 回答${questionKinds[e.questionKind]}`
    case 'answer':
      return `${personText(e.who)}：${clip(e.text)}`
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

/** A step: an event (`eventIndex` in the replay's events), or one student's introduction out of a batch (`intro`). */
export type ClassStep = ReplayStep & { moment: ClassMoment; eventIndex: number; intro: Intro | null }

/** The steps of a class: one an event, at its offset from the start; a batch of introductions a step each. */
export function classSteps(r: ClassReplay): ClassStep[] {
  const out: ClassStep[] = []
  r.events.forEach((m, eventIndex) => {
    const e = m.event
    if (e.kind === 'intros' && e.intros.length > 1) {
      for (const p of e.intros) out.push({ label: `新同学的自我介绍：${personText(p)}`, at: m.offsetMs, moment: m, eventIndex, intro: p })
      return
    }
    out.push({ label: eventLabel(e), at: m.offsetMs, moment: m, eventIndex, intro: e.kind === 'intros' ? (e.intros[0] ?? null) : null })
  })
  return out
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

/** Who is in the classroom after event `index` (in the order they came), and every look seen up to then. */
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

/* --- The class's seats. --- */

export interface Classmate {
  key: string
  person: Person
  /** Their look, from the first time they came into the room; null when the replay never showed it. */
  look: RosterPerson | null
  /** Whether the replay ever says them coming or going (if not, they are taken to be in the room all along). */
  rostered: boolean
}

/** Everyone in the class's replay, a seat each: the own student first, the others as they first appear. */
export function classmates(r: ClassReplay, own: number | null): Classmate[] {
  const seen = new Map<string, Classmate>()
  const add = (p: Person, look: RosterPerson | null = null, rostered = false) => {
    const key = personKey(p)
    const known = seen.get(key)
    if (known) {
      if (look && !known.look) known.look = look
      if (rostered) known.rostered = true
      return
    }
    seen.set(key, { key, person: { studentId: p.studentId, anonId: p.anonId, displayName: p.displayName }, look, rostered })
  }
  for (const m of r.events) {
    const e = m.event
    if (e.kind === 'roster') for (const p of [...e.joined, ...e.left]) add(p, p, true)
    else if (e.kind === 'intros') e.intros.forEach((p) => add(p))
    else if (e.kind === 'qa') [e.who, ...e.askers].forEach((p) => add(p))
    else if (e.kind === 'answer' || e.kind === 'called_on' || e.kind === 'rename') add(e.who)
  }
  const all = [...seen.values()]
  return [...all.filter((c) => own !== null && c.person.studentId === own), ...all.filter((c) => own === null || c.person.studentId !== own)]
}

/** The classroom after event `index`: who is in it, and each one's name then. */
export function roomAt(r: ClassReplay, mates: Classmate[], index: number): { present: Set<string>; names: Map<string, string> } {
  const present = new Set(mates.filter((c) => !c.rostered).map((c) => c.key))
  const names = new Map(mates.map((c) => [c.key, c.person.displayName]))
  for (const m of r.events.slice(0, index + 1)) {
    const e = m.event
    if (e.kind === 'roster') {
      for (const p of e.joined) present.add(personKey(p))
      for (const p of e.left) present.delete(personKey(p))
    } else if (e.kind === 'rename') names.set(personKey(e.who), e.newName)
  }
  return { present, names }
}

/* --- The record (beside the picture). --- */

/** A student's avatar: in the look they came in with, or the default when the replay has not shown it. */
const studentAvatar = (p: Person, looks: Map<string, RosterPerson>, size: 'sm' | 'md' | 'lg' = 'md') => {
  const seen = looks.get(personKey(p))
  return avatar({ studentId: p.studentId, aiType: seen?.aiType ?? null, avatar: seen?.avatar ?? null }, size)
}

/** A line said by someone: their avatar, their name, then the words. */
function said(face: HTMLElement, who: HTMLElement, text: string): HTMLElement[] {
  const body = el('div', 'cr-body')
  const words = el('p', 'cr-text', text)
  body.append(who, words)
  return [face, body]
}

/** What a step says in the record: the event (for a batch of introductions, the one student's). */
export function eventBody(step: Pick<ClassStep, 'moment' | 'intro'>, own: number | null, looks: Map<string, RosterPerson>): HTMLElement[] {
  const e = step.moment.event
  const teacher = () => el('span', 'rp-name', '老师')
  switch (e.kind) {
    case 'teacher':
      return said(avatar({ kind: 'teacher' }, 'sm'), teacher(), e.text)
    case 'segment': {
      const head = el('p', 'cr-segment-head')
      head.append(badge(`第 ${e.index} 段`, { tone: 'num', size: 'sm' }))
      return [head, el('p', 'cr-segment-text', e.text)]
    }
    case 'answer':
      return said(studentAvatar(e.who, looks, 'sm'), nameTag(e.who, own), e.text)
    case 'called_on': {
      const line = el('p', 'cr-note')
      line.append('老师点名 ', nameTag(e.who, own), ` 回答${questionKinds[e.questionKind]}`)
      return e.question ? [line, el('p', 'cr-text cr-call-question', e.question)] : [line]
    }
    case 'qa': {
      const head = el('p', 'cr-qa-head')
      head.append(badge('答疑', { tone: 'soft', size: 'sm' }))
      const asked = el('div', 'cr-asked')
      const who = el('p', 'cr-asker')
      who.append(nameTag(e.who, own), ' 问：')
      asked.append(who, el('p', 'cr-text', e.question))
      const more = e.askers.slice(1)
      if (more.length) {
        // Every other question of the kind, and who asked it, folded under how many there are.
        const fold = el('details', 'cr-askers')
        const summary = el('summary')
        for (const [k, v] of Object.entries(buttonAttrs({ variant: 'quiet', size: 'sm', className: 'cr-more' }))) summary.setAttribute(k, v)
        summary.textContent = `还有 ${more.length} 个同类的问题`
        const list = el('ol', 'cr-asker-list')
        for (const a of more) {
          const li = el('li', 'cr-asker-item')
          const who = el('p', 'cr-asker')
          who.append(nameTag(a, own), ' 问：')
          li.append(who, el('p', 'cr-text', a.question))
          list.append(li)
        }
        fold.append(summary, list)
        asked.append(fold)
      }
      const answer = el('div', 'cr-answer')
      answer.append(...said(avatar({ kind: 'teacher' }, 'sm'), teacher(), e.answer))
      return [head, asked, answer]
    }
    case 'intros': {
      const head = el('p', 'cr-qa-head')
      head.append(badge('自我介绍', { tone: 'soft', size: 'sm' }))
      const p = step.intro
      if (!p) return [head]
      const row = el('div', 'cr-intro')
      row.append(...said(studentAvatar(p, looks, 'sm'), nameTag(p, own), p.intro))
      return [head, row]
    }
    case 'roster': {
      const line = el('div', 'cr-note cr-roster-change')
      const group = (people: RosterPerson[], words: string) => {
        if (!people.length) return
        const p = el('p', 'cr-roster-line')
        const faces = el('span', 'cr-faces')
        for (const x of people.slice(0, 6)) faces.append(avatar(x, 'sm'))
        p.append(faces, el('span', 'cr-roster-words', `${names(people)} ${words}`))
        line.append(p)
      }
      group(e.joined, '进了教室')
      group(e.left, '离开了教室')
      return [line]
    }
    case 'rename':
      return [el('p', 'cr-note', eventLabel(e))]
    case 'dismissal':
      return [el('p', 'cr-note cr-end', '下课了')]
  }
}

/** Whether a step is about the own student: they speak, are called on, introduce themselves or ask. */
function aboutOwn(step: ClassStep, own: number | null): boolean {
  if (own === null) return false
  const e = step.moment.event
  if (e.kind === 'answer' || e.kind === 'called_on') return e.who.studentId === own
  if (e.kind === 'intros') return step.intro?.studentId === own
  if (e.kind === 'qa') return e.who.studentId === own || e.askers.some((a) => a.studentId === own)
  return false
}

/** One step in the record: its time, to jump to it, and what it says. */
export function recordItem(r: ClassReplay, steps: ClassStep[], i: number, own: number | null, looks: Map<string, RosterPerson>, onJump: (i: number) => void): HTMLLIElement {
  const step = steps[i]
  const li = el('li', 'cr-item')
  li.dataset.kind = step.moment.event.kind
  li.dataset.step = String(i)
  if (aboutOwn(step, own)) li.dataset.own = ''
  const { clock } = momentOf(r, step.moment)
  const jump = button({ label: clock, variant: 'ghost', size: 'sm', className: 'cr-jump', ariaLabel: `跳到 ${clock}：${step.label}` })
  jump.addEventListener('click', () => onJump(i))
  const body = el('div', 'cr-item-body')
  body.append(...eventBody(step, own, looks))
  li.append(jump, body)
  return li
}

/** A part of the class to jump to: its name and its first step. */
export interface Chapter {
  label: string
  step: number
}

/** The parts of a class: the doors opening, the introductions, the start, each segment, the questions, the end. */
export function chapters(steps: ClassStep[]): Chapter[] {
  const out: Chapter[] = []
  const once = new Set<string>()
  const add = (label: string, step: number, unique = true) => {
    if (unique && once.has(label)) return
    once.add(label)
    out.push({ label, step })
  }
  steps.forEach((s, i) => {
    const e = s.moment.event
    if (s.moment.offsetMs < 0) add('开门', i)
    if (e.kind === 'intros') add('自我介绍', i)
    if (s.moment.offsetMs >= 0 && e.kind !== 'dismissal') add('上课', i)
    if (e.kind === 'segment') add(`第 ${e.index} 段`, i)
    if (e.kind === 'qa') add('答疑', i)
    if (e.kind === 'dismissal') add('下课', i)
  })
  return out
}

/** The chapter step `index` is in: the last one starting at or before it. */
export function chapterAt(list: Chapter[], index: number): number {
  let at = -1
  list.forEach((c, k) => {
    if (c.step <= index) at = k
  })
  return at
}

export interface ClassSide {
  node: HTMLElement
  /** Shows step `index` as the one now: the time, who is in the room, the part of the class, the record. */
  update(index: number, instant: boolean): void
}

/** The record beside the picture. `onJump(i)` is called when the reader picks step `i`. */
export function classSide(r: ClassReplay, steps: ClassStep[], own: number | null, onJump: (i: number) => void): ClassSide {
  const side = el('aside', 'cr-side')
  side.setAttribute('aria-label', '课堂记录')

  const head = el('div', 'cr-side-head')
  const when = el('p', 'cr-when')
  const clock = el('span', 'cr-clock')
  const phase = el('span', 'cr-phase')
  when.append(clock, phase)
  const count = el('p', 'cr-room-count')
  head.append(when, count)

  const parts = chapters(steps)
  const toc = el('nav', 'cr-toc')
  toc.setAttribute('aria-label', '这节课的环节')
  const tocList = el('ol', 'cr-toc-list')
  const tocButtons = parts.map((c) => {
    const li = el('li')
    const b = button({ label: c.label, variant: 'quiet', size: 'sm', pill: true, className: 'cr-toc-item' })
    b.addEventListener('click', () => onJump(c.step))
    li.append(b)
    tocList.append(li)
    return b
  })
  toc.append(tocList)

  const log = el('ol', 'cr-log')
  // The record is a part of its own to scroll, by keyboard too.
  log.tabIndex = 0
  log.setAttribute('aria-label', '这节课的每一步')
  const looks = rosterAt(r.events, r.events.length - 1).looks
  const items = steps.map((_, i) => recordItem(r, steps, i, own, looks, onJump))
  log.append(...items)

  side.append(head)
  if (parts.length > 1) side.append(toc)
  side.append(log)

  return {
    node: side,
    update(index, instant) {
      const step = steps[index]
      if (!step) return
      const m = momentOf(r, step.moment)
      clock.textContent = m.clock
      phase.textContent = m.phase
      count.textContent = `教室里 ${rosterAt(r.events, step.eventIndex).inRoom.length} 位同学`
      const now = chapterAt(parts, index)
      tocButtons.forEach((b, k) => {
        if (k === now) b.setAttribute('aria-current', 'step')
        else b.removeAttribute('aria-current')
      })
      items.forEach((li, k) => {
        li.toggleAttribute('data-current', k === index)
        li.toggleAttribute('data-future', k > index)
      })
      keepInView(log, items[index], instant)
    },
  }
}

/** Scrolls the record so the step shown is in view. */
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

/* --- The classroom (the picture). --- */

/**
 * A speech bubble (`cr-bubble`): a small line over the words when there is one (and `more` at its end, +N). The words
 * are cut to a few lines for the eye (class-room.css); screen readers, and the record, have all of them.
 */
function bubble(text: string, tag = '', kind = '', more: Node | null = null): HTMLElement {
  const b = el('div', 'cr-bubble')
  if (kind) b.dataset.kind = kind
  if (tag || more) {
    const line = el('span', 'cr-bubble-tag', tag)
    if (more) line.append(more)
    b.append(line)
  }
  b.append(el('span', 'cr-bubble-text', text))
  return b
}

/** What a step shows in the classroom: who speaks (the teacher, a student), who is marked, a notice from the school. */
export interface Scene {
  teacher: { text: string; tag: string } | null
  student: { key: string; text: string; tag: string } | null
  /** A new student introducing themselves, beside the teacher. */
  guest: Intro | null
  /** Students marked: called on, just come into the room, the first few others who asked. */
  targets: string[]
  /** How many more asked the question than are marked. */
  moreAskers: number
  notice: string | null
}

export function sceneOf(step: ClassStep): Scene {
  const e = step.moment.event
  const s: Scene = { teacher: null, student: null, guest: null, targets: [], moreAskers: 0, notice: null }
  switch (e.kind) {
    case 'teacher':
      s.teacher = { text: e.text, tag: '' }
      break
    case 'segment':
      s.teacher = { text: e.text, tag: `第 ${e.index} 段` }
      break
    case 'called_on':
      s.teacher = e.question
        ? { text: `请 ${personText(e.who)} 回答：${e.question}`, tag: `点名 · ${questionKinds[e.questionKind]}` }
        : { text: `请 ${personText(e.who)} 回答${questionKinds[e.questionKind]}。`, tag: '点名' }
      s.targets = [personKey(e.who)]
      break
    case 'answer':
      s.student = { key: personKey(e.who), text: e.text, tag: '' }
      break
    case 'qa': {
      const more = e.askers.length - 1
      s.student = { key: personKey(e.who), text: e.question, tag: more > 0 ? `提问 · 还有 ${more} 个同类的问题` : '提问' }
      s.teacher = { text: e.answer, tag: '答疑' }
      const others = otherAskers(e)
      s.targets = others.slice(0, LIT_ASKERS).map(personKey)
      s.moreAskers = others.length - s.targets.length
      break
    }
    case 'intros':
      s.guest = step.intro
      if (!step.intro) s.notice = '新同学的自我介绍'
      break
    case 'roster':
      s.notice = eventLabel(e)
      s.targets = e.joined.map(personKey)
      break
    case 'rename':
      s.notice = eventLabel(e)
      s.targets = [personKey(e.who)]
      break
    case 'dismissal':
      s.notice = '下课了'
      break
  }
  return s
}

/**
 * Draws step `index` of a class in the classroom: the seats (in the room or not, with each one's name then), who
 * speaks and what, who is marked, and scrolls the one speaking into view.
 */
export function drawClassStep(stage: HTMLElement, r: ClassReplay, steps: ClassStep[], own: number | null, index: number, ctx: StepContext): void {
  const mates = classmates(r, own)
  const looks = rosterAt(r.events, r.events.length - 1).looks
  let room = stage.querySelector<HTMLElement>('.cr-room')
  if (!room || room.dataset.session !== String(r.sessionId)) {
    room = el('div', 'cr-room')
    room.dataset.session = String(r.sessionId)
    const front = el('div', 'cr-front')
    const board = el('div', 'cr-board')
    board.append(el('p', 'cr-board-title', sessionTitle(r)), el('p', 'cr-board-sub', `${r.className} · ${sessionHours(r)}`))
    const row = el('div', 'cr-stagerow')
    const teacher = el('div', 'cr-teacher')
    teacher.append(avatar({ kind: 'teacher' }, 'lg'), el('span', 'cr-podium'), personName('老师'))
    row.append(teacher, el('div', 'cr-talk'))
    front.append(board, row)
    const seats = el('ul', 'cr-seats')
    seats.setAttribute('aria-label', '同学们的座位')
    if (mates.length >= CROWD) seats.dataset.crowd = ''
    for (const c of mates) {
      const seat = el('li', 'cr-seat')
      seat.dataset.key = c.key
      if (own !== null && c.person.studentId === own) seat.dataset.own = ''
      const face = c.look ? avatar(c.look, 'lg') : studentAvatar(c.person, looks, 'lg')
      if (seat.hasAttribute('data-own')) face.dataset.own = ''
      seat.append(face, el('span', 'cr-desk'), el('span', 'cr-seat-name'))
      seats.append(seat)
    }
    room.append(front, seats)
    stage.replaceChildren(room)
  }
  const step = steps[index]
  if (!step) return
  const scene = sceneOf(step)
  const { present, names: nameNow } = roomAt(r, mates, step.eventIndex)
  const fresh = !ctx.instant

  // Last step's bubbles and marks away.
  for (const b of room.querySelectorAll('.cr-seat .cr-bubble')) b.remove()
  const talk = room.querySelector<HTMLElement>('.cr-talk')!
  talk.replaceChildren()
  const teacher = room.querySelector<HTMLElement>('.cr-teacher')!
  teacher.toggleAttribute('data-speaking', !!scene.teacher)

  let focus: HTMLElement | null = null
  let ownSeat: HTMLElement | null = null
  for (const seat of room.querySelectorAll<HTMLElement>('.cr-seat')) {
    const key = seat.dataset.key!
    const mate = mates.find((c) => c.key === key)!
    seat.toggleAttribute('data-offline', !present.has(key))
    seat.toggleAttribute('data-away', scene.guest !== null && personKey(scene.guest) === key)
    seat.toggleAttribute('data-target', scene.targets.includes(key))
    if (seat.hasAttribute('data-own')) ownSeat = seat
    const speaking = scene.student?.key === key
    seat.toggleAttribute('data-speaking', speaking)
    const name = seat.querySelector<HTMLElement>('.cr-seat-name')!
    name.replaceChildren(nameTag({ ...mate.person, displayName: nameNow.get(key) ?? mate.person.displayName }, own, true))
    if (speaking && scene.student) {
      const more = scene.moreAskers > 0 ? badge(`+${scene.moreAskers}`, { tone: 'soft', size: 'sm', className: 'cr-more-askers' }) : null
      if (more) more.title = `另外还有 ${scene.moreAskers} 位同学问了`
      const b = bubble(scene.student.text, scene.student.tag, 'student', more)
      if (fresh) b.dataset.fresh = ''
      seat.append(b)
      placeBubble(room, seat, b)
      keepInside(room, b)
      focus = seat
    }
    if (!focus && scene.targets.includes(key)) focus = seat
  }
  const seats = room.querySelector<HTMLElement>('.cr-seats')!
  seats.toggleAttribute('data-focus', !!(scene.student || scene.targets.length))

  if (scene.guest) {
    const g = scene.guest
    const key = personKey(g)
    const guest = el('div', 'cr-guest')
    if (own !== null && g.studentId === own) guest.dataset.own = ''
    const mate = mates.find((c) => c.key === key)
    const face = mate?.look ? avatar(mate.look, 'lg') : studentAvatar(g, looks, 'lg')
    if (guest.hasAttribute('data-own')) face.dataset.own = ''
    guest.append(face)
    // Who it is, at the head of their bubble: there is room for a long name there (on a phone too), the number whole.
    const who = el('span', 'cr-bubble-who')
    who.append(studentName(personInput(g, { className: 'cr-person-name' })), el('span', 'cr-bubble-who-tail', '的自我介绍'))
    const b = bubble(g.intro, '', 'guest', who)
    if (fresh) b.dataset.fresh = ''
    talk.append(guest, b)
  } else if (scene.teacher) {
    const b = bubble(scene.teacher.text, scene.teacher.tag, 'teacher')
    if (fresh) b.dataset.fresh = ''
    talk.append(b)
  } else if (scene.notice) {
    const n = el('p', 'cr-notice', scene.notice)
    if (fresh) n.dataset.fresh = ''
    talk.append(n)
  }

  if (index === 0) room.scrollTop = 0
  // Whoever speaks or is called on; when nobody is, the own student (their seat is the first).
  const shown = focus ?? ownSeat
  if (shown) follow(room, shown, ctx.instant)
}

/** A name under the teacher or a new student at the front: on one line, cut short (all of it in the tooltip). */
function personName(name: string): HTMLElement {
  const n = el('span', 'cr-person-name', name)
  n.title = name
  return n
}

/**
 * Puts a student's bubble under their seat when there is no room for it over the seat (the first row, under the
 * blackboard): so it is never hidden under the blackboard or cut off at the top of the classroom.
 */
export function placeBubble(room: HTMLElement, seat: HTMLElement, b: HTMLElement): void {
  const height = b.offsetHeight
  if (!height) return
  const front = room.querySelector<HTMLElement>('.cr-front')?.offsetHeight ?? 0
  if (seat.offsetTop - height - 8 < front) b.dataset.place = 'below'
}

/** Scrolls the classroom so a seat (and the bubble over it) is in view under the blackboard kept at the top. */
export function follow(room: HTMLElement, seat: HTMLElement, instant: boolean): void {
  const front = room.querySelector<HTMLElement>('.cr-front')
  const b = seat.querySelector<HTMLElement>('.cr-bubble')
  const below = b?.dataset.place === 'below'
  const top = seat.offsetTop - (b && !below ? b.offsetHeight : 0) - 12
  const bottom = seat.offsetTop + seat.offsetHeight + (b && below ? b.offsetHeight : 0) + 8
  const visibleTop = room.scrollTop + (front?.offsetHeight ?? 0)
  const visibleBottom = room.scrollTop + room.clientHeight
  let to: number | null = null
  if (top < visibleTop) to = top - (front?.offsetHeight ?? 0)
  else if (bottom > visibleBottom) to = bottom - room.clientHeight
  if (to === null) return
  if (typeof room.scrollTo === 'function') room.scrollTo({ top: Math.max(0, to), behavior: instant ? 'auto' : 'smooth' })
  else room.scrollTop = Math.max(0, to)
}

/** Moves a bubble back inside the classroom when it would stick out at a side, its tail still at the speaker. */
export function keepInside(room: HTMLElement, b: HTMLElement): void {
  const r = b.getBoundingClientRect()
  const view = room.getBoundingClientRect()
  if (!r.width || !view.width) return
  let shift = 0
  if (r.right > view.right - 8) shift = view.right - 8 - r.right
  if (r.left + shift < view.left + 8) shift = view.left + 8 - r.left
  if (!shift) return
  b.style.setProperty('--cr-shift', `${shift}px`)
}
