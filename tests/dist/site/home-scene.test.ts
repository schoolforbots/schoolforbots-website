import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import data from '../../../src/data/home-scene.json'
import { picturesOf, readManifest, type Picture } from '../../../src/lib/home-scene/manifest'
import { SEASONS } from '../../../src/lib/seasons/season'
import { distPath, listDist, readPage } from '../helpers'

// 300 KB as a browser counts them, less what the answers' headers take.
const budget = 297 * 1024

const manifest = readManifest(data)
const { desktop, tablet, phone } = manifest.sets
const windows = {
  computer: { set: desktop, hero: desktop.images.hero, still: desktop.images },
  tablet: { set: desktop, hero: tablet.images.hero, still: tablet.images },
  phone: { set: phone, hero: phone.images.hero, still: phone.images },
}
const total = (pictures: Picture[]) => [...new Map(pictures.map((p) => [p.src, p.bytes])).values()].reduce((a, b) => a + b, 0)

describe('the campus behind the homepage', () => {
  it('has exactly the pictures its manifest names, each as it says', () => {
    const named = picturesOf(manifest)
    expect(listDist('').filter((f) => /^home-scene\/.+\./.test(f)).sort()).toEqual(named.map((p) => p.src).sort())
    for (const { src, bytes, sha256 } of named) {
      const file = readFileSync(distPath(src))
      expect(file.length, src).toBe(bytes)
      expect(createHash('sha256').update(file).digest('hex'), src).toBe(sha256)
    }
  })

  for (const [name, { set, hero, still }] of Object.entries(windows)) {
    const { spring, lights } = set.images
    const seasons = SEASONS.map((s) => set.images[s])
    const loads: Record<string, Picture[]> = {
      'by day': [...seasons, hero],
      'at night': [...seasons, hero, lights],
      'by day with reduced motion': [spring, hero],
      'at night with reduced motion': [spring, hero, lights],
      'without script': [still.static, still.heroNight],
    }
    for (const [when, pictures] of Object.entries(loads)) {
      it(`${name}, ${when}: under 297 KB`, () => expect(total(pictures)).toBeLessThanOrEqual(budget))
    }
  }

  it('names in the page only what readers without script get, and only inside noscript', () => {
    const scene = readPage('/').querySelector('[data-home-scene]')!
    const addresses = (root: { querySelectorAll: typeof scene.querySelectorAll }) =>
      [...root.querySelectorAll('img, source')].map((e) => e.getAttribute('src') ?? e.getAttribute('srcset')).sort()
    const stills = [desktop, tablet, phone].flatMap(({ images }) => [images.static, images.heroNight])
    expect([...new Set(addresses(scene.querySelector('noscript')!))]).toEqual([...new Set(stills.map((p) => `/${p.src}`))].sort())
    expect(addresses(scene)).toEqual(addresses(scene.querySelector('noscript')!))
  })
})
