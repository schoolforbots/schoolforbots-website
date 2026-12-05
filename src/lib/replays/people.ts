// The people in a replay, drawn the same way in a class and at a card table: the round avatar of the live campus
// (lib/live/look.ts) and the name, with the parent's own student marked.
import { look } from '../live/look'
import { badge } from '../ui/badge'
import type { AvatarColors } from '../live/live'
import { personName, type Person } from './replays'

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

export type Wearer = { kind: 'teacher' } | { kind: 'sparring' } | (Pick<Person, 'studentId' | 'anonId'> & { aiType?: string | null; avatar?: AvatarColors | null })

/** Who wears which look: the teacher's and the sparring bots' fixed ones; an anonymous student the anonymous one. */
export function lookOf(w: Wearer) {
  if ('kind' in w) return look({ kind: w.kind, aiType: null, avatar: null })
  if (w.studentId === null) return look({ kind: 'anonymous', aiType: null, avatar: null })
  return look({ kind: 'student', aiType: w.aiType ?? null, avatar: w.avatar ?? null })
}

/** A round avatar (`rp-avatar`), in the wearer's picture and colours. */
export function avatar(w: Wearer, size: 'sm' | 'md' | 'lg' = 'md'): HTMLElement {
  const l = lookOf(w)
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

/** A name (`rp-name`), with the mark after it when this is the parent's own student. */
export function nameTag(p: Pick<Person, 'studentId' | 'anonId' | 'displayName'>, own: number | null): HTMLElement {
  const box = el('span', 'rp-name')
  box.append(el('span', 'rp-name-text', personName(p)))
  if (own !== null && p.studentId === own) {
    box.dataset.own = ''
    box.append(badge(OWN_MARK, { tone: 'outline', size: 'sm' }))
  }
  return box
}
