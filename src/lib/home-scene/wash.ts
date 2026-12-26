// The season's colour laid thinly over the whole campus, the family too. It is as much a part of the approved pictures
// as the campus itself, and turns with the campus's seasons: only the place on the page decides it.
import { SEASONS, type Season } from '../seasons/season.ts'

type Wash = [r: number, g: number, b: number, alpha: number]

export const WASH: Record<'day' | 'night', Record<Season, Wash>> = {
  day: {
    spring: [244, 170, 190, 0.13],
    summer: [150, 200, 110, 0.12],
    autumn: [249, 160, 63, 0.13],
    winter: [185, 212, 240, 0.22],
  },
  night: {
    spring: [233, 165, 182, 0.06],
    summer: [111, 158, 82, 0.07],
    autumn: [249, 160, 63, 0.06],
    winter: [170, 195, 220, 0.06],
  },
}

/** The colour at a place in SEASONS with `next` of the season after it, each colour weighing as much as its alpha. */
export function washAt(dark: boolean, season: number, next = 0): string {
  const colours = WASH[dark ? 'night' : 'day']
  const from = colours[SEASONS[season]]
  const to = next ? colours[SEASONS[season + 1]] : from
  const alpha = from[3] * (1 - next) + to[3] * next
  const [r, g, b] = [0, 1, 2].map((i) => (from[i] * from[3] * (1 - next) + to[i] * to[3] * next) / alpha)
  // Not `rgb()`, whose colours are whole numbers.
  return `color(srgb ${[r, g, b].map((v) => (v / 255).toFixed(5)).join(' ')} / ${alpha.toFixed(5)})`
}
