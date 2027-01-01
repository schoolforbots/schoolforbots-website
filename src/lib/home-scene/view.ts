// Where everything in the campus lies: which pictures a window gets and how much larger they are drawn, and what the
// scroll position does to them. All sizes are the pictures' own pixels unless they say otherwise.
import { SEASONS } from '../seasons/season'
import { LAYERS, type Layer, type SceneConfig, type SetName } from './manifest'

/** The pictures for a window, by its width with the scrollbar, as a media query has it. */
export const setFor = (scene: SceneConfig, windowWidth: number): SetName => (windowWidth > scene.frame.phoneMaxWidth ? 'desktop' : 'phone')

/** The family for a window: the small picture up to a tablet's width. */
export const heroFor = ({ frame, sets }: SceneConfig, windowWidth: number): string =>
  windowWidth > frame.tabletMaxWidth ? sets.desktop.images.hero : sets.tablet.images.hero

export interface View {
  set: SetName
  /** Page pixels to one of a picture's. */
  scale: number
  /** The size of the canvas. */
  cols: number
  rows: number
  /** The canvas's top left corner, on the approved picture. */
  left: number
  top: number
  /** How much further left a layer is drawn on a tablet. */
  shift: Record<Layer, number>
  /** How far the family sinks below the window, in page pixels. */
  heroDrop: number
}

// A division that should come out whole may not, by a hair.
const HAIR = 1e-6

/** `width` and `height` are the scene's own, in page pixels; `windowWidth` is as for `setFor`. */
export function viewOf(scene: SceneConfig, set: SetName, windowWidth: number, width: number, height: number): View {
  const { frame, sets } = scene
  const { tablet } = sets
  const [, , approvedWidth, approvedHeight] = sets[set].approved
  const scale =
    set === 'phone'
      ? width / frame.phoneBase
      : Math.max(
          height < frame.shortHeight ? frame.shortMinScale : frame.minScale,
          Math.ceil(width / frame.fullWidth),
          Math.floor(height / frame.fullHeight),
        )
  const cols = Math.ceil(width / scale - HAIR)
  const rows = Math.ceil(height / scale - HAIR)
  const onTablet = set === 'desktop' && windowWidth <= frame.tabletMaxWidth && scale === tablet.onlyAtScale
  const fixed = onTablet && windowWidth >= tablet.centerBelow
  return {
    set, scale, cols, rows,
    left: fixed ? tablet.left.sky - sets[set].approved[0] : Math.ceil((approvedWidth - cols) / 2),
    top: approvedHeight - rows,
    shift: Object.fromEntries(LAYERS.map((l) => [l, onTablet ? tablet.left[l] - tablet.left.sky : 0])) as Record<Layer, number>,
    heroDrop: onTablet ? tablet.heroDrop : 0,
  }
}

/** How far down the page the reader is, 0 to 1. A phone's window grows and shrinks with its address bar; `sceneHeight` does not. */
export const progressAt = (scrollY: number, pageHeight: number, sceneHeight: number) =>
  Math.max(0, Math.min(1, scrollY / Math.max(1, pageHeight - sceneHeight)))

/** Half the part of the page over which one season turns into the next. */
const TURN = 0.06

/** The season at a place on the page, as a place in SEASONS, and how much of the one after it is mixed in, 0 up to 1. */
export function seasonMix(progress: number): { season: number; next: number } {
  for (let i = SEASONS.length - 1; i > 0; i--) {
    const t = Math.max(0, Math.min(1, (progress - (i / SEASONS.length - TURN)) / (2 * TURN)))
    const next = t * t * (3 - 2 * t)
    if (next >= 1) return { season: i, next: 0 }
    if (next > 0) return { season: i - 1, next }
  }
  return { season: 0, next: 0 }
}

/** How far up each layer has moved. Only the progress decides it, so the same place on the page always looks the same. */
export function risen(scene: SceneConfig, set: SetName, progress: number): Record<Layer, number> {
  const { travel, travelUnit } = scene.sets[set]
  return Object.fromEntries(LAYERS.map((l) => [l, Math.round((travel[l] * progress) / travelUnit)])) as Record<Layer, number>
}
