import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { GROUND, GROUND_OPACITY, groundImage } from '../../src/lib/home-scene/ground'
import { SEASONS, seasonAt } from '../../src/lib/seasons/season'

describe('seasonAt', () => {
  it('splits the page into four seasons, top to bottom', () => {
    expect(SEASONS).toEqual(['spring', 'summer', 'autumn', 'winter'])
    expect(seasonAt(0, null)).toBe('spring')
    expect(seasonAt(0.3, null)).toBe('summer')
    expect(seasonAt(0.6, null)).toBe('autumn')
    expect(seasonAt(1, null)).toBe('winter')
  })

  it('treats a progress outside 0 to 1 as the nearest end', () => {
    expect(seasonAt(-1, null)).toBe('spring')
    expect(seasonAt(Number.NaN, null)).toBe('spring')
    expect(seasonAt(2, null)).toBe('winter')
  })

  it('holds the current season until the reader is clearly past a seam', () => {
    expect(seasonAt(0.252, 'spring')).toBe('spring')
    expect(seasonAt(0.26, 'spring')).toBe('summer')
    expect(seasonAt(0.245, 'summer')).toBe('summer')
    expect(seasonAt(0.24, 'summer')).toBe('spring')
  })

  it('jumps straight to a far season', () => {
    expect(seasonAt(0.9, 'spring')).toBe('winter')
    expect(seasonAt(0, 'winter')).toBe('spring')
  })
})

// Text with no card under it lies on the campus, on a ground that lets a little of it through. No picture of any season
// has a pixel darker than black or lighter than white; what is really there is measured in tests/browser/home-scene.mjs.
describe('contrast of text on the campus', () => {
  const css = readFileSync(fileURLToPath(new URL('../../src/styles/tokens.css', import.meta.url)), 'utf8')
  const block = (selector: string) => {
    const open = css.indexOf('{', css.indexOf(selector))
    return css.slice(open + 1, css.indexOf('}', open))
  }
  const tokens = (body: string) =>
    Object.fromEntries([...body.matchAll(/--sfb-([a-z-]+)\s*:\s*(#[0-9a-fA-F]{6})\s*;/g)].map((m) => [m[1], m[2]]))
  const themes = { light: tokens(block(':root {')), dark: tokens(block(":root[data-theme='dark']")) }

  type Rgb = number[]
  const rgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
  const luminance = (colour: Rgb) => {
    const [r, g, b] = colour.map((c) => c / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  const contrast = (a: Rgb, b: Rgb) => {
    const [x, y] = [luminance(a), luminance(b)]
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
  }

  it('the ground lets no more than a tenth of what is behind it through', () => {
    expect(GROUND_OPACITY).toBeGreaterThanOrEqual(0.9)
    expect(groundImage(GROUND.light)).toContain("fill='rgb(255,253,242)'")
    expect(groundImage(GROUND.dark)).toContain("fill='rgb(14,20,18)'")
  })

  for (const theme of ['light', 'dark'] as const) {
    for (const [name, pixel] of Object.entries({ darkest: 0, lightest: 255 })) {
      const under = GROUND[theme].map((c) => c * GROUND_OPACITY + pixel * (1 - GROUND_OPACITY))
      it(`${theme}, over the ${name} pixel: text 4.5`, () => {
        for (const ink of ['ink', 'mute', 'link']) expect(contrast(rgb(themes[theme][ink]), under), ink).toBeGreaterThanOrEqual(4.5)
      })
      it(`${theme}, over the ${name} pixel: large text and graphics 3`, () => {
        for (const ink of ['ink', 'highlight']) expect(contrast(rgb(themes[theme][ink]), under), ink).toBeGreaterThanOrEqual(3)
      })
    }
  }
})
