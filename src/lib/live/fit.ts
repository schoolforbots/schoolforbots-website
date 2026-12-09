// Fitting the live map to a small screen. On a phone the map keeps a size where
// the avatars can be told apart and scrolls sideways (LiveCampus.astro), so the
// page has to bring what matters into the part that shows, and keep what floats
// over the map inside it:
//
// - a new view scrolls to where its people are (or to the place just left);
// - an avatar's card stays inside the part of the map that shows;
// - a tap near a thin block of the timeline counts as a tap on it;
// - a hint is shown once a visit.
import type { Layout, Point } from './rooms'

/** The scrollLeft that puts the share `x` of a `width` wide map in the middle of a `view` wide window, kept in bounds. */
export function scrollTarget(x: number, width: number, view: number): number {
  const most = Math.max(0, width - view)
  return Math.round(Math.max(0, Math.min(most, x * width - view / 2)))
}

/**
 * Across the picture, the middle of the people a view shows (teachers and students alike, and its "+N"), as a share of
 * its width; null with no one in it.
 */
export function crowdCentre(layout: Pick<Layout, 'placed' | 'extra'>): number | null {
  const xs = [...layout.placed.map((p) => p.at[0]), ...layout.extra.map((e) => e.at[0])]
  if (!xs.length) return null
  return (Math.min(...xs) + Math.max(...xs)) / 2
}

/**
 * Where a view should be scrolled to when it comes up: the place just left when coming back out to the campus (`from`
 * is its spot on the campus); the middle of its people inside; nowhere (null: leave it) on the campus otherwise.
 */
export function landingX(kind: string, crowd: number | null, from: Point | null): number | null {
  if (kind === 'campus') return from ? from[0] : null
  return crowd ?? 0.5
}

export interface Bounds {
  left: number
  top: number
  right: number
  bottom: number
}

/** Room left around a card at the edge of what shows. */
export const CARD_EDGE = 8
/** Between an avatar's middle and the card over it (or under it). */
export const CARD_GAP = 28

/**
 * Where an avatar's card goes: centred over the avatar at (`x`, `y`), moved sideways to stay inside `bounds` (what
 * shows of the map, in the same coordinates), and under the avatar when there is no room above it. `left` is the card's
 * middle; `top` its top edge.
 */
export function placeCard(x: number, y: number, card: { width: number; height: number }, bounds: Bounds): { left: number; top: number; below: boolean } {
  const half = card.width / 2
  const lo = bounds.left + CARD_EDGE + half
  const hi = bounds.right - CARD_EDGE - half
  const left = lo > hi ? (bounds.left + bounds.right) / 2 : Math.max(lo, Math.min(hi, x))
  const above = y - CARD_GAP - card.height
  const below = above < bounds.top + CARD_EDGE && y + CARD_GAP + card.height <= bounds.bottom - CARD_EDGE
  return { left, top: below ? y + CARD_GAP : above, below }
}

/** A finger's reach: blocks this far (px) to either side of a tap still count. */
export const REACH = 22

/**
 * Of blocks (their left and right edges, in px), the one a tap at `x` means; -1 for none. A block narrower than a
 * finger (under 2 × `reach`) within `reach` of the tap comes first, the nearest of them (the later where as near, as it
 * is drawn on top): the wide one beside it is easy to hit elsewhere. Else the one under the tap.
 */
export function nearestBlock(blocks: readonly { left: number; right: number }[], x: number, reach = REACH): number {
  let best = -1
  let bestGap = Infinity
  let under = -1
  blocks.forEach((b, i) => {
    const gap = x < b.left ? b.left - x : x > b.right ? x - b.right : 0
    if (gap === 0) under = i
    if (b.right - b.left < reach * 2 && gap <= reach && gap <= bestGap) {
      best = i
      bestGap = gap
    }
  })
  return best >= 0 ? best : under
}

/**
 * How tall the search's matches may be: down to the bottom of what shows (above an open keyboard), at most their
 * usual height, and never too short to show a match or two.
 */
export function listHeight(top: number, viewportBottom: number, usual: number): number {
  return Math.max(120, Math.min(usual, viewportBottom - top - 8))
}

/**
 * Whether a hint keyed `key` may be shown in this visit (the tab's sessionStorage); `seen()` marks it shown. With no
 * storage it shows once per page.
 */
export function oncePerVisit(key: string, storage: Pick<Storage, 'getItem' | 'setItem'> | null = safeSession()): { due: () => boolean; seen: () => void } {
  let local = false
  return {
    due: () => {
      if (local) return false
      try {
        return storage?.getItem(key) !== 'seen'
      } catch {
        return true
      }
    },
    seen: () => {
      local = true
      try {
        storage?.setItem(key, 'seen')
      } catch {
        // Not remembered past this page.
      }
    },
  }
}

function safeSession(): Storage | null {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage
  } catch {
    return null
  }
}
