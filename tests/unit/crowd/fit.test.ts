import { describe, expect, it } from 'vitest'
import { room, stand } from '../../../src/lib/crowd/fit'

/** The stage inside the card: in a window 1440 wide, 390 and 320. */
const WIDE = 942
const PHONE = 340
const NARROW = 270

/** Widths over heights that differ as real pictures do. */
const mixed = (n: number) => Array.from({ length: n }, (_, i) => 0.4 + ((i * 37) % 41) / 100)
const same = (n: number, ratio: number) => Array<number>(n).fill(ratio)

describe('how the group photo stands', () => {
  it('everybody is on the stage, once, and the top 30% of each is above the row in front', () => {
    for (const width of [WIDE, PHONE, NARROW])
      for (const n of [6, 7, 30, 31, 120, 121, 300])
        for (const ratios of [mixed(n), same(n, 0.5), same(n, 1.2)]) {
          const height = room(n, width)
          const { at, order } = stand(ratios, width, height)
          expect([...order].sort((a, b) => a - b)).toEqual([...Array(n).keys()])
          for (const [i, { x, y, w, h }] of at.entries()) {
            expect(x).toBeGreaterThanOrEqual(0)
            expect(x + w).toBeLessThanOrEqual(width + 1)
            expect(y).toBeGreaterThanOrEqual(0)
            expect(y + h).toBeLessThanOrEqual(height + 1)
            expect(w / h).toBeCloseTo(ratios[i], 5)
          }
          const rows = [...new Set(at.map((p) => p.y))].sort((a, b) => a - b)
          for (let r = 1; r < rows.length; r++) expect(rows[r] - rows[r - 1]).toBeGreaterThan(at[0].h * 0.3)
        }
  })

  it('goes from the back row to the front, each from the left, the newest in front', () => {
    const { at, order } = stand(same(120, 0.5), WIDE, room(120, WIDE))
    for (let k = 1; k < order.length; k++) {
      const [a, b] = [at[order[k - 1]], at[order[k]]]
      expect(b.y > a.y || (b.y === a.y && b.x > a.x)).toBe(true)
    }
    expect(at[0].y).toBe(Math.max(...at.map((p) => p.y)))
  })

  it('students 0.5 wide are at least 96 pixels high on a computer and 64 on a phone, on a stage not too high', () => {
    for (const n of [6, 30, 120, 300]) {
      expect(stand(same(n, 0.5), WIDE, room(n, WIDE)).at[0].h).toBeGreaterThanOrEqual(96)
      expect(stand(same(n, 0.5), PHONE, room(n, PHONE)).at[0].h).toBeGreaterThanOrEqual(64)
      expect(room(n, WIDE)).toBeLessThanOrEqual(630)
      expect(room(n, PHONE)).toBeLessThanOrEqual(1050)
    }
  })
})
