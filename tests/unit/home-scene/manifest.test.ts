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
    ['sky.seasons.autumn.night', (c) => (c.sky.seasons.autumn.night = [[24, 24, 56]])],
    ['sky.nightStep', (c) => delete c.sky.nightStep],
    ['sky.moonlight', (c) => c.sky.moonlight.push(255)],
    ['sets.phone.sky.nightLimit', (c) => delete c.sets.phone.sky.nightLimit],
    ['sets.desktop.sky.moonGlow.falloff', (c) => (c.sets.desktop.sky.moonGlow.falloff = '33.75')],
    ['sets.phone.lights', (c) => c.sets.phone.lights.shift()],
    ['sets.phone.lights', (c) => c.sets.phone.lights.splice(1, 2, c.sets.phone.lights[2], c.sets.phone.lights[1])],
    ['sets.desktop.lights', (c) => (c.sets.desktop.lights[1].layer = 'cloud')],
    ['sets.desktop.lights', (c) => (c.sets.desktop.lights[1].y = 0)],
    ['sets.desktop.lights.2.sheetY', (c) => delete c.sets.desktop.lights[2].sheetY],
    ['sets.desktop.edge', (c) => delete c.sets.desktop.edge],
    ['sets.desktop.edge.rect', (c) => c.sets.desktop.edge.rect.pop()],
    ['night.selfMultiply', (c) => delete c.night.selfMultiply],
    ['night.haze.far', (c) => delete c.night.haze.far],
    ['night.seasons.summer.scale', (c) => (c.night.seasons.summer.scale[1] = null)],
    ['night.hero.add', (c) => delete c.night.hero.add],
    ['veil.night', (c) => delete c.veil.night],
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
    expect(page.sets.phone.images.lights).toBe(`/${data.sets.phone.images.lights.src}`)
    expect(JSON.stringify(page)).not.toMatch(/sha256|bytes|static|heroNight|gamma|license/i)
  })
})
