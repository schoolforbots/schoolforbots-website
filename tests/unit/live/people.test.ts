import { describe, expect, it } from 'vitest'
import type { Figure } from '../../../src/lib/live/live'
import { inListOrder, opensDetail } from '../../../src/lib/live/people'
import { layoutFor } from '../../../src/lib/live/rooms'

const figure = (key: string, over: Partial<Figure> = {}): Figure => ({
  key,
  kind: 'student',
  place: 'dorm',
  name: key,
  number: null,
  status: '在宿舍',
  tableId: null,
  aiType: null,
  avatar: null,
  room: null,
  role: 'resident',
  seat: null,
  ...over,
})

describe('who opens on a click', () => {
  it('a student by name; not an anonymous one, a teacher or a bot', () => {
    expect(opensDetail({ kind: 'student', number: '#0012' })).toBe(true)
    expect(opensDetail({ kind: 'anonymous', number: null })).toBe(false)
    expect(opensDetail({ kind: 'teacher', number: null })).toBe(false)
  })
})

describe('the order of a list', () => {
  it('named students by number, then the rest as they came', () => {
    const list = [
      figure('a', { kind: 'anonymous' }),
      figure('b', { number: '#0030' }),
      figure('c', { kind: 'anonymous' }),
      figure('d', { number: '#0004' }),
    ]
    expect(inListOrder(list).map((f) => f.key)).toEqual(['d', 'b', 'a', 'c'])
  })
})

describe('a "+N" knows who it holds', () => {
  it('on the campus, the dorm\'s "+N" holds exactly those with no avatar of their own', () => {
    const figures = Array.from({ length: 600 }, (_, i) => figure(`s${i}`, { number: `#${String(i + 1).padStart(4, '0')}`, seat: i }))
    const scene = { figures } as unknown as Parameters<typeof layoutFor>[0]
    const layout = layoutFor(scene, { kind: 'campus' }, new Date('2026-12-01T12:00:00+08:00'))
    const extra = layout.extra.find((e) => e.figures[0]?.place === 'dorm')!
    expect(extra.figures).toHaveLength(extra.count)
    const placed = new Set(layout.placed.map((p) => p.figure.key))
    expect(extra.figures.every((f) => !placed.has(f.key))).toBe(true)
    expect(placed.size + extra.count).toBe(600)
  })
})
