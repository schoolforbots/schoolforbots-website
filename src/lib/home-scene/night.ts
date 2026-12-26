// Turns the day's pictures into the night's: there are none of the night itself, only one of its lights. Colours are
// changed by the canvas's own blending. Reading the pixels would be simpler and exact, but browsers that guard against
// fingerprinting change what is read, and WebKit has no `ctx.filter`.
import type { Season } from '../seasons/season'
import type { Layer, Rgb, SceneConfig, SetName, Tone } from './manifest'
import { canvasOf } from './sky'

/** What night does to a layer: the farther ones fade into the lower end of the season's sky. */
export function toneOf({ night, sky }: SceneConfig, season: Season, layer: Layer): Tone {
  const { scale, add } = night.seasons[season]
  const haze = night.haze[layer]
  const low = sky.seasons[season].night[1]
  return {
    scale: scale.map((v) => v * (1 - haze)) as Rgb,
    add: add.map((v, i) => v * (1 - haze) + low[i] * haze) as Rgb,
  }
}

interface Part {
  y: number
  height: number
  tone: Tone
}

function darkened({ selfMultiply, gain, offset }: SceneConfig['night'], picture: HTMLImageElement, parts: Part[]) {
  const [canvas, ctx] = canvasOf(picture.naturalWidth, picture.naturalHeight)
  const fill = (colour: (tone: Tone, i: number) => number) => {
    for (const { y, height, tone } of parts) {
      ctx.fillStyle = `rgb(${[0, 1, 2].map((i) => Math.max(0, colour(tone, i))).join(' ')})`
      ctx.fillRect(0, y, canvas.width, height)
    }
  }
  ctx.drawImage(picture, 0, 0)
  ctx.globalCompositeOperation = 'multiply'
  ctx.globalAlpha = selfMultiply
  ctx.drawImage(picture, 0, 0)
  ctx.globalAlpha = 1
  fill(({ scale }, i) => scale[i] * gain * 255)
  ctx.globalCompositeOperation = 'lighter'
  fill(({ scale, add }, i) => add[i] + scale[i] * offset * 255)
  // The colours were laid over the gaps as well.
  ctx.globalCompositeOperation = 'destination-in'
  ctx.drawImage(picture, 0, 0)
  return [canvas, ctx] as const
}

/**
 * One season's pictures at night, laid out as `picture` is, without the clouds. `lights` may still be missing. `edged`:
 * the canvas is no wider than the set's `edge` is for.
 */
export function nightSheet(scene: SceneConfig, set: SetName, season: Season, picture: HTMLImageElement, lights: HTMLImageElement | null, edged: boolean): HTMLCanvasElement {
  const { strips, lights: lit, edge, size: [width] } = scene.sets[set]
  const parts = strips.flatMap(({ layer, sheetY: y, height }) => (layer === 'cloud' ? [] : [{ y, height, tone: toneOf(scene, season, layer) }]))
  const [canvas, ctx] = darkened(scene.night, picture, parts)
  if (!lights) return canvas
  for (const { layer, kind, sheetY, height, y } of lit) {
    const strip = strips.find((s) => s.layer === layer)
    if (!strip) continue
    const down = strip.sheetY - strip.y
    ctx.globalCompositeOperation = kind === 'glow' ? 'screen' : 'source-over'
    ctx.save()
    if (edged && edge && edge.layer === layer && edge.kind === kind) {
      const [left, top, w, h] = edge.rect
      ctx.drawImage(lights, ...edge.sheetAt, w, h, left, top + down, w, h)
      ctx.beginPath()
      ctx.rect(0, y + down, width, height)
      ctx.rect(left, top + down, w, h)
      ctx.clip('evenodd')
    }
    ctx.drawImage(lights, 0, sheetY, width, height, 0, y + down, width, height)
    ctx.restore()
  }
  return canvas
}

export const nightHero = ({ night }: SceneConfig, picture: HTMLImageElement): HTMLCanvasElement =>
  darkened(night, picture, [{ y: 0, height: picture.naturalHeight, tone: night.hero }])[0]
