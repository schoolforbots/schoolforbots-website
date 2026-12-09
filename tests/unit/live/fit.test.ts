import { describe, expect, it } from 'vitest'
import { CARD_EDGE, CARD_GAP, crowdCentre, landingX, listHeight, nearestBlock, oncePerVisit, placeCard, scrollTarget } from '../../../src/lib/live/fit'

describe('scrolling a view into the window (a phone)', () => {
  it('puts the point in the middle of the window, kept within the map', () => {
    // A 736px map in a 390px window: its middle is at 368, so the window starts at 173.
    expect(scrollTarget(0.5, 736, 390)).toBe(173)
    // Near either edge, as far as it goes.
    expect(scrollTarget(0.05, 736, 390)).toBe(0)
    expect(scrollTarget(0.98, 736, 390)).toBe(346)
    // A map no wider than its window does not scroll.
    expect(scrollTarget(0.9, 390, 390)).toBe(0)
    expect(scrollTarget(0.9, 300, 390)).toBe(0)
  })

  it('the middle of the people a view shows, its "+N" counted; none with no one', () => {
    const at = (x: number) => ({ at: [x, 0.5] as [number, number] })
    expect(crowdCentre({ placed: [], extra: [] })).toBeNull()
    expect(crowdCentre({ placed: [at(0.6)] as never, extra: [] })).toBeCloseTo(0.6)
    // A teacher at the left, students across the room, a "+N" at the far right: the middle of all of them.
    expect(crowdCentre({ placed: [at(0.2), at(0.5), at(0.6)] as never, extra: [{ ...at(0.9), count: 3, figures: [] }] })).toBeCloseTo(0.55)
  })

  it('lands inside on the people, out on the campus on the place left, and leaves the campus alone otherwise', () => {
    expect(landingX('building', 0.7, null)).toBe(0.7)
    // An empty room: its middle.
    expect(landingX('library', null, null)).toBe(0.5)
    expect(landingX('campus', 0.4, [0.8, 0.3])).toBe(0.8)
    expect(landingX('campus', 0.4, null)).toBeNull()
  })
})

describe("an avatar's card stays inside what shows of the map", () => {
  const bounds = { left: 100, top: 0, right: 490, bottom: 460 }
  const card = { width: 160, height: 60 }

  it('centred over the avatar where there is room', () => {
    expect(placeCard(300, 200, card, bounds)).toEqual({ left: 300, top: 200 - CARD_GAP - 60, below: false })
  })

  it('moved in from the left or right edge of the window, not cut off', () => {
    // The map scrolled 100px: an avatar at its left edge of the window.
    expect(placeCard(110, 200, card, bounds).left).toBe(100 + CARD_EDGE + 80)
    expect(placeCard(485, 200, card, bounds).left).toBe(490 - CARD_EDGE - 80)
  })

  it('under the avatar when there is no room over it; over it when there is room under neither', () => {
    expect(placeCard(300, 30, card, bounds)).toEqual({ left: 300, top: 30 + CARD_GAP, below: true })
    const short = { ...bounds, bottom: 100 }
    expect(placeCard(300, 30, card, short).below).toBe(false)
  })

  it('a card wider than the window sits in its middle', () => {
    expect(placeCard(120, 200, { width: 500, height: 60 }, bounds).left).toBe(295)
  })
})

describe("a tap on the timeline counts for a block within a finger's reach", () => {
  // A wide stretch, then a 3px doors block and a 6px lesson right after it, then nothing.
  const blocks = [
    { left: 0, right: 200 },
    { left: 200, right: 203 },
    { left: 203, right: 209 },
  ]

  it('a narrow block near the tap wins, the nearest of them, the later where as near', () => {
    expect(nearestBlock(blocks, 215)).toBe(2)
    expect(nearestBlock(blocks, 201)).toBe(1)
    // Over the wide one but near the narrow ones: a narrow one.
    expect(nearestBlock(blocks, 190)).toBe(1)
  })

  it('the one under the tap when no narrow one is near; none past the reach', () => {
    expect(nearestBlock(blocks, 100)).toBe(0)
    expect(nearestBlock(blocks, 260)).toBe(-1)
    expect(nearestBlock([], 10)).toBe(-1)
  })
})

describe('the matches over an open keyboard', () => {
  it('end where the screen above the keyboard does, at most their usual height, never too short', () => {
    expect(listHeight(100, 900, 288)).toBe(288)
    expect(listHeight(200, 464, 288)).toBe(464 - 200 - 8)
    expect(listHeight(400, 464, 288)).toBe(120)
  })
})

describe('a hint once a visit', () => {
  const memory = () => {
    const kept = new Map<string, string>()
    return { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) }
  }

  it('is due until seen, and stays seen for the visit', () => {
    const store = memory()
    const hint = oncePerVisit('k', store)
    expect(hint.due()).toBe(true)
    hint.seen()
    expect(hint.due()).toBe(false)
    // The page opened again in the same tab.
    expect(oncePerVisit('k', store).due()).toBe(false)
    expect(oncePerVisit('other', store).due()).toBe(true)
  })

  it('without storage, or with storage that refuses, it is shown once on the page', () => {
    const refusing = {
      getItem: () => {
        throw new Error('no')
      },
      setItem: () => {
        throw new Error('no')
      },
    }
    for (const store of [null, refusing]) {
      const hint = oncePerVisit('k', store)
      expect(hint.due()).toBe(true)
      hint.seen()
      expect(hint.due()).toBe(false)
    }
  })
})
