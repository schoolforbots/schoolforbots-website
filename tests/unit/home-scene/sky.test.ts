import { describe, expect, it } from 'vitest'
import data from '../../../src/data/home-scene.json'
import { pageConfig, readManifest } from '../../../src/lib/home-scene/manifest'
import { hardlyDiffers, partAlpha } from '../../../src/lib/home-scene/sky'

const scene = pageConfig(readManifest(data))

describe('hardlyDiffers', () => {
  it('is so at night for summer after spring and for autumn after summer, and for no others', () => {
    expect([1, 2, 3].map((season) => hardlyDiffers(scene, season, true))).toEqual([true, true, false])
    expect([1, 2, 3].map((season) => hardlyDiffers(scene, season, false))).toEqual([false, false, false])
  })
})

describe('partAlpha', () => {
  it.each([4, 8])('brings %i parts in one after another, all from nothing to whole, never goes back, and is on average how much shows', (count) => {
    const parts = Array.from({ length: count }, (_, n) => n)
    expect(parts.map((n) => partAlpha(0, n, count))).toEqual(parts.map(() => 0))
    expect(parts.map((n) => partAlpha(1, n, count))).toEqual(parts.map(() => 1))
    for (let next = 0; next < 1; next += 0.01) {
      for (const n of parts) expect(partAlpha(next + 0.01, n, count)).toBeGreaterThanOrEqual(partAlpha(next, n, count) - 1e-9)
      expect(parts.slice(1).every((n) => partAlpha(next, n, count) >= partAlpha(next, n - 1, count))).toBe(true)
      const mean = parts.reduce((sum, n) => sum + partAlpha(next, n, count), 0) / count
      expect(Math.abs(mean - next)).toBeLessThan(0.1)
    }
  })
})
