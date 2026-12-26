import { describe, expect, it } from 'vitest'
import data from '../../../src/data/home-scene.json'
import { pageConfig, picturesOf, readManifest } from '../../../src/lib/home-scene/manifest'

const changed = (change: (copy: any) => void) => {
  const copy = structuredClone(data)
  change(copy)
  return copy
}

describe('readManifest', () => {
  it('reads the file there is, with every picture once', () => {
    expect(picturesOf(readManifest(data))).toHaveLength(17)
  })

  it.each<[string, (copy: any) => void]>([
    ['version', (c) => (c.version = 2)],
    ['frame.shortHeight', (c) => delete c.frame.shortHeight],
    ['sets.phone.travel.near', (c) => (c.sets.phone.travel.near = '420')],
    ['sets.desktop.strips', (c) => c.sets.desktop.strips.reverse()],
    ['sets.desktop.images.summer', (c) => (c.sets.desktop.images.summer.sha256 = c.sets.desktop.images.spring.sha256)],
    ['sets.tablet.images.static', (c) => delete c.sets.tablet.images.static],
    ['sky.seasons.winter.day', (c) => c.sky.seasons.winter.day.pop()],
    ['veil.opacity', (c) => (c.veil.opacity = null)],
  ])('refuses a file whose %s is wrong', (path, change) => {
    expect(() => readManifest(changed(change))).toThrow(path)
  })

  it('refuses what is no manifest at all', () => {
    for (const nothing of [null, undefined, [], 'home-scene']) expect(() => readManifest(nothing)).toThrow('version')
  })
})

describe('pageConfig', () => {
  it('gives the page addresses from the root, and leaves out what its script does not use', () => {
    const page = pageConfig(readManifest(data))
    expect(page.sets.desktop.images.spring).toBe(`/${data.sets.desktop.images.spring.src}`)
    expect(JSON.stringify(page)).not.toMatch(/sha256|bytes|static|night/i)
  })
})
