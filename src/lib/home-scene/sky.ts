// The sky behind the campus. It is painted by the formula the approved pictures were made with instead of being
// downloaded: two colours from top to bottom, the sun or the moon's glow, and a 4 by 4 pattern of dots between the steps.
import { SEASONS, type Season } from '../seasons/season'
import type { SceneConfig } from './manifest'
import type { View } from './view'

export function canvasOf(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return [canvas, canvas.getContext('2d')!]
}

// Past 14 times its falloff the glow changes no pixel; the file allows more.
const GLOW_ENDS = 14

/**
 * One season's sky. `sheet` has what is in it: by day the season's pictures, for the clouds; at night the lights, for the
 * moon and the stars. Without them there is no moon's glow either.
 */
export function paintSky(scene: SceneConfig, view: View, season: Season, dark: boolean, sheet: HTMLImageElement | null): HTMLCanvasElement {
  const { dither, dayStep, nightStep, glowRadius, seasons, moonlight } = scene.sky
  const { sky, strips, lights, approved, size } = scene.sets[view.set]
  const { left, top, cols, rows } = view
  const [upper, lower] = seasons[season][dark ? 'night' : 'day']
  const light = dark ? moonlight : seasons[season].sunlight
  const limit = dark ? sky.nightLimit : sky.dayLimit
  const step = dark ? nightStep : dayStep
  const [canvas, ctx] = canvasOf(cols, rows)
  const row = (y: number) => {
    const t = Math.max(0, Math.min(1, y / limit))
    return upper.map((v, i) => v + (lower[i] - v) * t)
  }
  const stepped = (v: number, x: number, y: number) => Math.floor(v / step + (dither[y & 3][x & 3] + 0.5) / 16) * step

  // The pattern repeats every four columns, so away from the glow four of them are enough.
  const [tile, tileCtx] = canvasOf(4, rows)
  const four = tileCtx.createImageData(4, rows)
  for (let y = 0, o = 0; y < rows; y++) {
    const colour = row(y + top)
    for (let x = 0; x < 4; x++, o += 4) {
      for (let i = 0; i < 3; i++) four.data[o + i] = stepped(colour[i], x + left, y + top)
      four.data[o + 3] = 255
    }
  }
  tileCtx.putImageData(four, 0, 0)
  ctx.fillStyle = ctx.createPattern(tile, 'repeat')!
  ctx.fillRect(0, 0, cols, rows)

  const { center: [cx, cy], radius, falloff, amount } = dark ? { ...sky.moonGlow, radius: 0 } : sky.sun
  const reach = falloff * Math.min(glowRadius, GLOW_ENDS)
  const x0 = Math.max(left, Math.floor(cx - reach))
  const x1 = Math.min(left + cols, Math.ceil(cx + reach))
  const y0 = Math.max(top, Math.floor(cy - reach))
  const y1 = Math.min(top + rows, Math.ceil(cy + reach))
  if (x1 > x0 && y1 > y0 && (sheet || !dark)) {
    const glow = ctx.createImageData(x1 - x0, y1 - y0)
    for (let y = y0, o = 0; y < y1; y++) {
      const colour = row(y)
      for (let x = x0; x < x1; x++, o += 4) {
        const away = Math.hypot(x - cx, y - cy)
        const lit = away < radius ? 1 : amount * Math.exp(-away / falloff)
        for (let i = 0; i < 3; i++) glow.data[o + i] = stepped(colour[i] + (light[i] - colour[i]) * lit, x, y)
        glow.data[o + 3] = 255
      }
    }
    ctx.putImageData(glow, x0 - left, y0 - top)
  }

  if (sheet) {
    const { sheetY, height, y } = dark ? lights[0] : strips[0]
    ctx.drawImage(sheet, 0, sheetY, size[0], height, -left - approved[0], y - approved[1] - top, size[0], height)
  }
  return canvas
}

// Which quarter each dot of the 4 by 4 pattern belongs to: one in every row and every column. An eighth has every other row of one.
const QUARTERS = [
  [0, 2, 1, 3],
  [3, 1, 2, 0],
  [1, 3, 0, 2],
  [2, 0, 3, 1],
]

/** Whether a season's sky is next to the same as the one before it, for which more may lie between them in the dark. */
export function hardlyDiffers({ sky }: SceneConfig, season: number, dark: boolean): boolean {
  const [before, after] = [season - 1, season].map((i) => sky.seasons[SEASONS[i]][dark ? 'night' : 'day'].flat())
  return Math.max(...after.map((v, i) => Math.abs(v - before[i]))) < (dark ? 40 : 20)
}

/**
 * A sky in four parts, each with a quarter of its dots, or in eight if it `hardly` differs from the one before. Two
 * seasons' skies are only a few steps of colour apart, and laid over one another whole they would change all at once at
 * each step; the parts come in one after another (`partAlpha`).
 */
export function partsOf(sky: HTMLCanvasElement, hardly: boolean): HTMLCanvasElement[] {
  const part = (i: number) => (hardly ? QUARTERS.flat()[i] * 2 + ((i >> 2) & 1) : QUARTERS.flat()[i])
  return Array.from({ length: hardly ? 8 : 4 }, (_, n) => {
    const [mask, maskCtx] = canvasOf(4, 4)
    const dots = maskCtx.createImageData(4, 4)
    for (let i = 0; i < 16; i++) dots.data[i * 4 + 3] = part(i) === n ? 255 : 0
    maskCtx.putImageData(dots, 0, 0)
    const [canvas, ctx] = canvasOf(sky.width, sky.height)
    ctx.fillStyle = ctx.createPattern(mask, 'repeat')!
    ctx.fillRect(0, 0, sky.width, sky.height)
    ctx.globalCompositeOperation = 'source-in'
    ctx.drawImage(sky, 0, 0)
    return canvas
  })
}

/**
 * How much of part `n` of `count` shows once `next` of the coming season does; all are the same at the start and the end.
 * Eight are further apart in between: with skies so alike the dots do not show.
 */
export const partAlpha = (next: number, n: number, count: number) =>
  Math.max(0, Math.min(1, next + ((n + 0.5) / count - 0.5) * (count > 4 ? 6.4 : 3.2) * next * (1 - next)))
