import { describe, expect, it } from 'vitest'
import { pickSome } from '../../../src/lib/live/map'

describe('who moves in a round', () => {
  it('picks each at most once, so no student has two characters over them at once', () => {
    const list = ['a', 'b', 'c', 'd', 'e', 'f']
    for (let round = 0; round < 500; round++) {
      const picked = pickSome(list, 3)
      expect(picked).toHaveLength(3)
      expect(new Set(picked).size).toBe(3)
      for (const p of picked) expect(list).toContain(p)
    }
  })

  it('picks no more than there are, and leaves the list as it was', () => {
    const list = [1, 2]
    expect(pickSome(list, 5).sort()).toEqual([1, 2])
    expect(pickSome([], 3)).toEqual([])
    expect(list).toEqual([1, 2])
  })
})
