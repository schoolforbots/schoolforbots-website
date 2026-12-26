// The sky behind the campus. It is painted by the formula the approved pictures were made with instead of being
// downloaded: two colours from top to bottom, the sun and its glow, and a 4 by 4 pattern of dots between the steps.
import type { Season } from '../seasons/season'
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

/** One season's sky by day, with the clouds from `sheet`, that season's pictures, when they are there. */
export function paintSky(scene: SceneConfig, view: View, season: Season, sheet: HTMLImageElement | null): HTMLCanvasElement {
  const { dither, dayStep, glowRadius, seasons } = scene.sky
  const { sky, strips, approved, size } = scene.sets[view.set]
  const { left, top, cols, rows } = view
  const [upper, lower] = seasons[season].day
  const light = seasons[season].sunlight
  const [canvas, ctx] = canvasOf(cols, rows)
  const row = (y: number) => {
    const t = Math.max(0, Math.min(1, y / sky.dayLimit))
    return upper.map((v, i) => v + (lower[i] - v) * t)
  }
  const stepped = (v: number, x: number, y: number) => Math.floor(v / dayStep + (dither[y & 3][x & 3] + 0.5) / 16) * dayStep

  // The pattern repeats every four columns, so away from the sun four of them are enough.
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

  const { center: [cx, cy], radius, falloff, amount } = sky.sun
  const reach = falloff * Math.min(glowRadius, GLOW_ENDS)
  const x0 = Math.max(left, Math.floor(cx - reach))
  const x1 = Math.min(left + cols, Math.ceil(cx + reach))
  const y0 = Math.max(top, Math.floor(cy - reach))
  const y1 = Math.min(top + rows, Math.ceil(cy + reach))
  if (x1 > x0 && y1 > y0) {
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
    const [cloud] = strips
    ctx.drawImage(sheet, 0, cloud.sheetY, size[0], cloud.height, -left - approved[0], cloud.y - approved[1] - top, size[0], cloud.height)
  }
  return canvas
}

// Which quarter each dot of the 4 by 4 pattern belongs to: one in every row and every column.
const QUARTERS = [
  [0, 2, 1, 3],
  [3, 1, 2, 0],
  [1, 3, 0, 2],
  [2, 0, 3, 1],
]

/**
 * A sky in four quarters of its dots. Two seasons' skies are only a few steps of colour apart, and laid over one
 * another whole they would change all at once at each step; the quarters come in one after another (`quarterAlpha`).
 */
export function quartersOf(sky: HTMLCanvasElement): HTMLCanvasElement[] {
  return [0, 1, 2, 3].map((quarter) => {
    const [mask, maskCtx] = canvasOf(4, 4)
    const dots = maskCtx.createImageData(4, 4)
    QUARTERS.flat().forEach((q, i) => (dots.data[i * 4 + 3] = q === quarter ? 255 : 0))
    maskCtx.putImageData(dots, 0, 0)
    const [canvas, ctx] = canvasOf(sky.width, sky.height)
    ctx.fillStyle = ctx.createPattern(mask, 'repeat')!
    ctx.fillRect(0, 0, sky.width, sky.height)
    ctx.globalCompositeOperation = 'source-in'
    ctx.drawImage(sky, 0, 0)
    return canvas
  })
}

/** How much of a quarter shows once `next` of the coming season does; all four are the same at the start and the end. */
export const quarterAlpha = (next: number, quarter: number) => Math.max(0, Math.min(1, next + (quarter - 1.5) * 0.8 * next * (1 - next)))
