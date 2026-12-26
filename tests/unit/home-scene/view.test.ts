import { describe, expect, it } from 'vitest'
import data from '../../../src/data/home-scene.json'
import { pageConfig, readManifest } from '../../../src/lib/home-scene/manifest'
import { heroFor, progressAt, risen, seasonMix, setFor, viewOf } from '../../../src/lib/home-scene/view'
import { quarterAlpha } from '../../../src/lib/home-scene/sky'

const scene = pageConfig(readManifest(data))
const view = (width: number, height: number) => viewOf(scene, setFor(scene, width), width, width, height)

describe('viewOf', () => {
  it.each([
    [390, 844, 'phone', 1],
    [599, 900, 'phone', 599 / 390],
    [600, 900, 'desktop', 2],
    [844, 390, 'desktop', 1], // a phone on its side
    [970, 400, 'desktop', 2],
    [1440, 900, 'desktop', 2],
    [1920, 1080, 'desktop', 2],
    [1921, 1080, 'desktop', 3],
    [2560, 1440, 'desktop', 3],
    [3440, 1440, 'desktop', 4],
    [1080, 1920, 'desktop', 3],
  ])('%i by %i: the %s pictures, %f times as large', (width, height, set, scale) => {
    expect(view(width, height)).toMatchObject({ set, scale })
  })

  it('always covers the window', () => {
    for (let width = 280; width < 4000; width += 7) {
      for (const height of [320, 479, 480, 844, 1300, 1700]) {
        const { cols, rows, scale } = view(width, height)
        expect(cols * scale, `${width}x${height}`).toBeGreaterThanOrEqual(width - 0.01)
        expect(rows * scale).toBeGreaterThanOrEqual(height - 0.01)
        expect(cols * scale).toBeLessThan(width + scale)
      }
    }
  })

  it('a phone sees all of the picture and no more, whatever its width', () => {
    for (let width = 280; width < 600; width++) expect(view(width, 800)).toMatchObject({ cols: 390, left: 0 })
  })

  it('moves the layers and sinks the family on a tablet only, and at twice the size only', () => {
    expect(view(768, 1024)).toMatchObject({ left: 168, heroDrop: 20, shift: { mtn: 0, far: -116, near: 132 } })
    expect(view(767, 1024)).toMatchObject({ left: 168, heroDrop: 20 })
    expect(view(700, 1024).left).toBe(185)
    for (const [w, h] of [[1024, 768], [844, 390], [800, 1700], [390, 844]]) expect(view(w, h)).toMatchObject({ heroDrop: 0, shift: { far: 0, near: 0 } })
  })

  it('has a family picture for each size of window', () => {
    expect(heroFor(scene, 1024)).toBe(scene.sets.desktop.images.hero)
    for (const width of [390, 768, 1023]) expect(heroFor(scene, width)).toBe(scene.sets.tablet.images.hero)
  })
})

describe('the way down', () => {
  it('goes from 0 to 1 whatever the length of the page', () => {
    expect(progressAt(0, 6000, 900)).toBe(0)
    expect(progressAt(5100, 6000, 900)).toBe(1)
    expect(progressAt(6100, 7000, 900)).toBe(1)
    expect(progressAt(-80, 6000, 900)).toBe(0)
    expect(progressAt(9000, 6000, 900)).toBe(1)
    expect(progressAt(0, 500, 900)).toBe(0)
  })

  it('changes the season around the quarters and nowhere else', () => {
    expect([0, 0.07, 0.189].map(seasonMix)).toEqual(Array(3).fill({ season: 0, next: 0 }))
    expect(seasonMix(0.25)).toEqual({ season: 0, next: 0.5 })
    expect([0.311, 0.375, 0.439].map(seasonMix)).toEqual(Array(3).fill({ season: 1, next: 0 }))
    expect(seasonMix(0.625)).toEqual({ season: 2, next: 0 })
    expect([0.811, 0.84, 1].map(seasonMix)).toEqual(Array(3).fill({ season: 3, next: 0 }))
  })

  it('moves each layer in step with the page, the near ones further', () => {
    expect(risen(scene, 'desktop', 0)).toEqual({ mtn: 0, far: 0, mid: 0, near: 0, fore: 0 })
    expect(risen(scene, 'desktop', 1)).toEqual({ mtn: 25, far: 60, mid: 103, near: 215, fore: 350 })
    expect(risen(scene, 'phone', 0.5)).toEqual({ mtn: 20, far: 55, mid: 100, near: 210, fore: 260 })
  })

  it('brings the four quarters of a sky in one after another, all from nothing to whole', () => {
    for (const q of [0, 1, 2, 3]) {
      expect(quarterAlpha(0, q)).toBe(0)
      expect(quarterAlpha(1, q)).toBe(1)
      for (let t = 0; t < 1; t += 0.01) expect(quarterAlpha(t + 0.01, q)).toBeGreaterThanOrEqual(quarterAlpha(t, q) - 1e-9)
    }
    expect(quarterAlpha(0.5, 3)).toBeGreaterThan(quarterAlpha(0.5, 0))
  })
})
