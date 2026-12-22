// The people in a replay, drawn the same way in a class and at a card table: the round avatar of the live campus
// (lib/live/look.ts) and the name with the student number, the parent's own student marked.
import { look } from '../live/look'
import { badge } from '../ui/badge'
import type { AvatarColors } from '../live/live'
import { studentName, studentNameText, type StudentNameInput } from '../ui/student-name'
import type { Person } from './replays'

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

export type Wearer = { kind: 'teacher' } | { kind: 'sparring' } | (Pick<Person, 'studentId'> & { aiType?: string | null; avatar?: AvatarColors | null })

/** Who wears which look: the teacher's and the sparring bots' fixed ones; a student with no number the anonymous one. */
export function lookOf(w: Wearer) {
  if ('kind' in w) return look({ kind: w.kind, aiType: null, avatar: null })
  if (w.studentId === null) return look({ kind: 'anonymous', aiType: null, avatar: null })
  return look({ kind: 'student', aiType: w.aiType ?? null, avatar: w.avatar ?? null })
}

/** A round avatar (`rp-avatar`), in the wearer's picture and colours. */
export function avatar(w: Wearer, size: 'sm' | 'md' | 'lg' = 'md'): HTMLElement {
  return avatarFromLook(lookOf(w), size)
}

/** A recorded public appearance need not have a student identity. */
export function avatarFromLook(l: ReturnType<typeof look>, size: 'sm' | 'md' | 'lg' = 'md'): HTMLElement {
  const node = el('span', 'rp-avatar')
  node.dataset.size = size
  node.style.setProperty('--avatar-bg', l.background)
  node.style.setProperty('--avatar-border', l.border)
  const img = el('img')
  img.alt = ''
  img.decoding = 'async'
  img.src = l.image
  node.append(img)
  return node
}

/** The words that mark the parent's own student. */
export const OWN_MARK = '自家孩子'

/**
 * Someone in a replay for the shared student name (lib/ui/student-name.ts): a student by name and number; a sparring
 * bot (`bot`), and one an older school sent without a number, by name alone.
 */
export const personInput = (p: Pick<Person, 'studentId' | 'displayName'> & { bot?: boolean }, more: Pick<StudentNameInput, 'className' | 'cut'> = {}): StudentNameInput => ({
  name: p.displayName,
  studentId: p.bot ? null : p.studentId,
  anonymous: !!p.bot || p.studentId === null,
  ...more,
})

/** Someone's name as plain words, for a label or a sentence: 阿杰家的小鱼 #0037. */
export const personText = (p: Pick<Person, 'studentId' | 'displayName'> & { bot?: boolean }): string => studentNameText(personInput(p))

/**
 * A name and the student number (the shared student name, `rp-name-text`) in `rp-name`, with the mark after them when
 * this is the parent's own student. A long name runs on to the next line; on a replay's stage, where there is no room
 * for a second line (`onStage`), it is cut short instead, the number and the mark still shown, the full name in a
 * tooltip when it is tapped, pointed at or reached with Tab.
 */
export function nameTag(p: Pick<Person, 'studentId' | 'displayName'> & { bot?: boolean }, own: number | null, onStage = false): HTMLElement {
  const box = el('span', 'rp-name')
  box.append(studentName(personInput(p, onStage ? { className: 'rp-name-text', cut: 'tip' } : { className: 'rp-name-text' })))
  if (own !== null && p.studentId === own) {
    box.dataset.own = ''
    box.append(badge(OWN_MARK, { tone: 'outline', size: 'sm' }))
  }
  return box
}

/**
 * Who else was in a row of the list (`rp-with`): a small tag first (同桌, 对手), then each of them (`rp-mates`), side by
 * side when there is room, each on a line of its own when not, a long name running on to the next line. The words around
 * them are left to the row's name for screen readers.
 */
export function withLine(tag: string, people: HTMLElement[]): HTMLElement {
  const line = el('span', 'rp-with')
  const mates = el('span', 'rp-mates')
  mates.append(...people)
  line.append(badge(tag, { tone: 'quiet', size: 'sm', className: 'rp-with-tag' }), mates)
  return line
}
