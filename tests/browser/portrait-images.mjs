// Made-up pictures for handing in: every kind the school refuses, the ones just good enough, and ones that say they are
// turned. Nothing here is anybody: a few coloured blocks, each corner of the figure another colour, so that a picture
// turned or mirrored is not mistaken for one that is not.
import { crc32 } from 'node:zlib'
import sharp from 'sharp'

const CLEAR = { r: 0, g: 0, b: 0, alpha: 0 }
const block = (width, height, background) => ({ create: { width, height, channels: 4, background } })

/** The figure alone, `width` by `height`, its four quarters red, green, blue and yellow (or tinted by `n`). */
async function figure(width, height, n = 0) {
  const colours = [[200, 40, 40 + n], [40, 160, 60 + n], [50, 70, 200 - n], [230, 190, 40 + n]]
  const [w, h] = [Math.ceil(width / 2), Math.ceil(height / 2)]
  const parts = colours.map(([r, g, b], i) => ({ input: block(i % 2 ? width - w : w, i > 1 ? height - h : h, { r, g, b, alpha: 1 }), left: i % 2 ? w : 0, top: i > 1 ? h : 0 }))
  return sharp(block(width, height, CLEAR)).composite(parts).png().toBuffer()
}

/** The figure on a clear canvas. */
export async function on(width, height, w, h, { left = Math.floor((width - w) / 2), top = Math.floor((height - h) / 2), n = 0, more = [] } = {}) {
  return sharp(await sharp(block(width, height, CLEAR)).composite([{ input: await figure(w, h, n), left, top }, ...more]).png().toBuffer())
}

const chunk = (type, data) => {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data])
  const out = Buffer.alloc(body.length + 8)
  out.writeUInt32BE(data.length)
  body.copy(out, 4)
  out.writeUInt32BE(crc32(body), body.length + 4)
  return out
}
/** A PNG with one more chunk right after its first (33 bytes in). */
const withChunk = (png, type, data) => Buffer.concat([png.subarray(0, 33), chunk(type, data), png.subarray(33)])
/** A PNG made `size` bytes long by a note nobody reads. */
const padded = (png, size) => withChunk(png, 'tEXt', Buffer.concat([Buffer.from('Comment\0'), Buffer.alloc(size - png.length - 12 - 8, 'x')]))
const u32 = (...values) => {
  const b = Buffer.alloc(values.length * 4)
  values.forEach((v, i) => b.writeUInt32BE(v, i * 4))
  return b
}

/** A good picture, another one for each `n`. */
export const good = async (n = 0) => (await on(700, 900, 300, 700, { n })).png().toBuffer()
export const goodWebp = async (n = 0) => (await on(700, 900, 300, 700, { n })).webp({ lossless: true }).toBuffer()

/**
 * Those that will not do: name, file name, the file, and what the school's `reason` for it is (`size`: too big).
 * @returns {Promise<[string, string, Buffer, string][]>}
 */
export async function bad() {
  const five = 5 * 1024 * 1024
  const png = await good()
  const jpg = await sharp(png).flatten({ background: '#fff' }).jpeg().toBuffer()
  const frames = [await good(1), await good(9)]
  // Of 1000 × 1000 pixels, 901 rows filled right across between the clear ones, and 99 clear: 9.9%.
  const rows = async (filled) => (await on(1000, 1000, 1000, filled, { left: 0, top: 50 })).png().toBuffer()
  return [
    ['1 JPG', 'a.jpg', jpg, 'format'],
    ['2 JPG called .png', 'a.png', jpg, 'format'],
    ['3 SVG', 'a.svg', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="700" height="900"><rect x="200" y="100" width="300" height="700" fill="#c33"/></svg>'), 'format'],
    ['4 GIF', 'a.gif', await sharp(frames, { join: { animated: true } }).gif().toBuffer(), 'format'],
    ['4 moving PNG', 'a.png', withChunk(png, 'acTL', u32(1, 0)), 'animated'],
    ['4 moving WebP', 'a.webp', await sharp(frames, { join: { animated: true } }).webp().toBuffer(), 'animated'],
    ['5 over 5 MB', 'a.png', padded(png, five + 1), 'size'],
    ['6 4097 wide', 'a.png', await (await on(4097, 900, 300, 700)).png().toBuffer(), 'dimensions'],
    ['6 4097 high', 'a.webp', await (await on(700, 4097, 300, 700)).webp().toBuffer(), 'dimensions'],
    ['7 399 high', 'a.png', await (await on(700, 900, 300, 399)).png().toBuffer(), 'too_short'],
    ['8 1210 by 1000', 'a.png', await (await on(1600, 1200, 1210, 1000)).png().toBuffer(), 'too_wide'],
    ['9 no transparency', 'a.png', await sharp(png).flatten({ background: '#fff' }).png().toBuffer(), 'not_transparent'],
    ['10 one corner', 'a.png', await (await on(700, 900, 300, 700, { more: [{ input: block(20, 20, { r: 9, g: 9, b: 9, alpha: 1 }), left: 680, top: 0 }] })).png().toBuffer(), 'not_transparent'],
    ['11 9.9% clear', 'a.png', await rows(901), 'not_transparent'],
    ['12 all clear', 'a.png', await sharp(block(700, 900, CLEAR)).png().toBuffer(), 'empty'],
    ['13 damaged', 'a.png', Buffer.concat([png.subarray(0, 60), Buffer.alloc(400, 7)]), 'broken'],
    ['13 cut short', 'a.webp', (await goodWebp()).subarray(0, 100), 'broken'],
  ]
}

/**
 * Those just good enough.
 * @returns {Promise<[string, string, Buffer][]>}
 */
export async function edge() {
  const png = await good()
  return [
    ['exactly 5 MB', 'a.png', padded(png, 5 * 1024 * 1024)],
    ['4096 a side', 'a.png', await (await on(4096, 4096, 1500, 3000)).png().toBuffer()],
    ['400 high', 'a.png', await (await on(700, 900, 300, 400)).png().toBuffer()],
    ['1200 by 1000', 'a.png', await (await on(1600, 1200, 1200, 1000)).png().toBuffer()],
    ['exactly 10% clear', 'a.png', await (await on(1000, 1000, 1000, 900, { left: 0, top: 50 })).png().toBuffer()],
  ]
}

/**
 * Ones that say they are turned, and one with a faint glow and shadow outside the figure.
 * @returns {Promise<[string, string, Buffer][]>}
 */
export async function turned() {
  const base = await on(1100, 1000, 700, 600, { left: 90, top: 250 })
  const as = (orientation) => base.clone().withMetadata({ orientation })
  const glow = { input: block(420, 860, { r: 90, g: 60, b: 200, alpha: 0.3 }), left: 140, top: 20 }
  return [
    ['PNG upright', 'a.png', await base.clone().png().toBuffer()],
    ...(await Promise.all([3, 6, 8, 5].map(async (o) => [`PNG turned (${o})`, 'a.png', await as(o).png().toBuffer()]))),
    ...(await Promise.all([3, 6].map(async (o) => [`WebP turned (${o})`, 'a.webp', await as(o).webp({ lossless: true }).toBuffer()]))),
    ['a faint glow', 'a.png', await sharp(await sharp(block(700, 900, CLEAR)).composite([glow, { input: await figure(300, 700), left: 200, top: 100 }]).png().toBuffer()).png().toBuffer()],
  ]
}
