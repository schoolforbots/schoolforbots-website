import { describe, expect, it } from 'vitest'
import { SEASONS } from '../../../src/lib/seasons/season'
import { WASH, washAt } from '../../../src/lib/home-scene/wash'

const numbers = (colour: string) => colour.match(/[\d.]+/g)!.map(Number)
/** What is left to see of black and of white under a colour. */
const over = (colour: string) => {
  const [r, g, b, alpha] = numbers(colour)
  return [r, g, b].flatMap((v) => [v * alpha, v * alpha + 1 - alpha])
}

describe('washAt', () => {
  for (const [theme, colours] of Object.entries(WASH)) {
    const dark = theme === 'night'

    it(`is the season's own colour away from the turns, ${theme}`, () => {
      SEASONS.forEach((season, i) => {
        const [r, g, b, alpha] = colours[season]
        const [red, green, blue, opacity] = numbers(washAt(dark, i))
        expect([red * 255, green * 255, blue * 255].map(Math.round)).toEqual([r, g, b])
        expect(opacity).toBe(alpha)
      })
    })

    it(`goes from one season to the next in a straight line, whatever is under it, ${theme}`, () => {
      for (let season = 0; season < 3; season++) {
        const [from, to] = [over(washAt(dark, season)), over(washAt(dark, season + 1))]
        for (const next of [0.001, 0.25, 0.5, 0.9, 0.999]) {
          over(washAt(dark, season, next)).forEach((v, i) => expect(v).toBeCloseTo(from[i] + (to[i] - from[i]) * next, 4))
        }
      }
    })
  }
})
