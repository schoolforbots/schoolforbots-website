import sharp from 'sharp'
import { describe, expect, it } from 'vitest'
import { readHeader, scanner } from '../../../src/lib/parent/portrait-image'

const CLEAR = { r: 0, g: 0, b: 0, alpha: 0 }
const image = (w: number, h: number) => sharp({ create: { width: w, height: h, channels: 4, background: CLEAR } })
const png = (w: number, h: number) => image(w, h).png().toBuffer()

/** A picture `w` by `h`, how opaque each pixel is given by `alpha`, gone over `rows` at a time. */
function look(w: number, h: number, alpha: (x: number, y: number) => number, rows = 7) {
  const s = scanner(w, h)
  for (let y = 0; y < h; y += rows) {
    const n = Math.min(rows, h - y)
    const part = new Uint8ClampedArray(w * n * 4)
    for (let i = 0; i < w * n; i++) part[i * 4 + 3] = alpha(i % w, y + Math.floor(i / w))
    s.add(y, part)
  }
  return s.done()
}
const box = (left: number, top: number, w: number, h: number, a = 255) => (x: number, y: number) => (x >= left && x < left + w && y >= top && y < top + h ? a : 0)

describe('what a file is, by its bytes', () => {
  it('knows a PNG and each kind of WebP, and their sizes', async () => {
    expect(readHeader(await png(40, 30))).toEqual({ width: 40, height: 30 })
    expect(readHeader(await image(41, 30).webp({ lossless: true }).toBuffer())).toEqual({ width: 41, height: 30 })
    expect(readHeader(await image(42, 31).webp().toBuffer())).toEqual({ width: 42, height: 31 })
    expect(readHeader(await sharp(await png(43, 32)).flatten({ background: '#fff' }).webp().toBuffer())).toEqual({ width: 43, height: 32 })
  })

  it('refuses what is neither, what moves, and what is too big', async () => {
    expect(readHeader(await sharp(await png(20, 20)).jpeg().toBuffer())).toBe('format')
    expect(readHeader(await sharp(await png(20, 20)).gif().toBuffer())).toBe('format')
    for (const words of ['', '<svg xmlns="http://www.w3.org/2000/svg"/>']) expect(readHeader(new TextEncoder().encode(words))).toBe('format')
    expect(readHeader(await png(4097, 2))).toBe('dimensions')
    expect(readHeader(await png(2, 4096))).toEqual({ width: 2, height: 4096 })
    const still = await png(20, 20)
    const chunk = (type: string, data = 'x') => Buffer.concat([Buffer.from([0, 0, 0, data.length]), Buffer.from(type + data), Buffer.alloc(4)])
    expect(readHeader(Buffer.concat([still.subarray(0, 33), chunk('acTL'), still.subarray(33)]))).toBe('animated')
    // The letters alone, in a note, move nothing.
    expect(readHeader(Buffer.concat([still.subarray(0, 33), chunk('tEXt', 'acTL ANIM'), still.subarray(33)]))).toEqual({ width: 20, height: 20 })
    const frames = await Promise.all([1, 2].map((v) => sharp({ create: { width: 20, height: 20, channels: 4, background: { r: v * 90, g: 0, b: 0, alpha: 1 } } }).png().toBuffer()))
    expect(readHeader(await sharp(frames, { join: { animated: true } }).webp().toBuffer())).toBe('animated')
  })
})

describe('where the figure is, and whether it will do', () => {
  it('finds its edges, however many rows come at a time', () => {
    for (const rows of [1, 7, 512]) expect(look(500, 600, box(100, 50, 200, 450), rows)).toEqual({ left: 100, top: 50, width: 200, height: 450 })
  })

  it('takes half opaque for the figure and leaves out what is fainter', () => {
    const glow = (a: number) => (x: number, y: number) => Math.max(box(100, 50, 200, 450)(x, y), box(80, 30, 240, 490, a)(x, y))
    expect(look(500, 600, glow(127))).toMatchObject({ width: 200, height: 450 })
    expect(look(500, 600, glow(128))).toMatchObject({ width: 240, height: 490 })
  })

  it('goes by the school’s numbers, to the pixel', () => {
    expect(look(500, 600, box(100, 50, 200, 400))).toMatchObject({ height: 400 })
    expect(look(500, 600, box(100, 50, 200, 399))).toBe('too_short')
    expect(look(700, 600, box(50, 50, 600, 500))).toMatchObject({ width: 600 })
    expect(look(700, 600, box(50, 50, 601, 500))).toBe('too_wide')
    // A tenth of 500 × 500 clear, and one pixel fewer.
    expect(look(500, 500, box(0, 20, 500, 450))).toMatchObject({ height: 450 })
    expect(look(500, 500, (x, y) => (x === 9 && y === 5 ? 1 : box(0, 20, 500, 450)(x, y)))).toBe('not_transparent')
    for (const [cx, cy] of [[0, 0], [499, 0], [0, 599], [499, 599]]) expect(look(500, 600, (x, y) => (x === cx && y === cy ? 1 : box(100, 50, 200, 450)(x, y)))).toBe('not_transparent')
    expect(look(500, 600, () => 0)).toBe('empty')
    expect(look(500, 600, box(100, 50, 200, 450, 127))).toBe('empty')
  })
})
