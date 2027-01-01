import { describe, expect, it } from 'vitest'
import data from '../../../src/data/home-scene.json'
import { pageConfig, readManifest } from '../../../src/lib/home-scene/manifest'
import { toneOf } from '../../../src/lib/home-scene/night'

const scene = pageConfig(readManifest(data))

describe('toneOf', () => {
  it('leaves the near layers in the colours of the season', () => {
    for (const layer of ['near', 'fore'] as const) expect(toneOf(scene, 'autumn', layer)).toEqual(data.night.seasons.autumn)
  })

  it('takes the far ones towards the lower end of the sky, by how hazy they are', () => {
    const { scale, add } = data.night.seasons.spring
    const { mtn } = data.night.haze
    const low = data.sky.seasons.spring.night[1]
    const tone = toneOf(scene, 'spring', 'mtn')
    for (const i of [0, 1, 2]) {
      expect(tone.scale[i]).toBeCloseTo(scale[i] * (1 - mtn))
      expect(tone.add[i]).toBeCloseTo(add[i] * (1 - mtn) + low[i] * mtn)
    }
  })

  it('ends in the sky itself where the haze is whole', () => {
    const thick = { ...scene, night: { ...scene.night, haze: { ...scene.night.haze, far: 1 } } }
    expect(toneOf(thick, 'winter', 'far')).toEqual({ scale: [0, 0, 0], add: scene.sky.seasons.winter.night[1] })
  })
})
