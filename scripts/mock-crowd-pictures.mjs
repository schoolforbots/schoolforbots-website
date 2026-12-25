// Made-up pictures for the homepage's group photo at the mock school (mock-crowd.mjs): nobody's, all drawn here. Each
// comes as the school keeps it, cut to the figure and in the sizes the group photo asks for. Of a set (`kind`):
//   colour  characters, no two alike, 800 to 1600 high and 0.4 to 0.8 times as wide, with shading and grain;
//   flat    a plain figure 400 by 800, each of the first 300 in a colour of its own: any two of the colours are 42 or
//           more apart in red, green or blue, so that whose pixel it is can be told on a screenshot;
//   wide    figures exactly 1.2 times as wide as high, the widest the school takes.
// Drawing takes a while, so what is drawn is kept in node_modules/.cache.
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

/** Another number whenever the drawings or the sizes change, so that no old one is found. */
const EDITION = 1
const cache = fileURLToPath(new URL(`../node_modules/.cache/mock-crowd/${EDITION}/`, import.meta.url))

/** The sizes and how much each may weigh, as the school makes them. */
const MOST_BYTES = { 160: 3276, 192: 3584, 320: 10_240 }
export const SIZES = Object.keys(MOST_BYTES).map(Number)

/** The `n`th set of numbers from 0 to 1, always the same. */
function dice(n) {
  let seed = (n + 1) * 2654435761
  return () => {
    seed = (Math.imul(seed ^ (seed >>> 15), 2246822519) + 0x9e3779b9) >>> 0
    return ((seed ^ (seed >>> 13)) >>> 0) / 2 ** 32
  }
}

/** Seven steps of red, green and blue, without the ones close to a white or a dark page. */
const COLOURS = []
for (let r = 0; r < 7; r++) for (let g = 0; g < 7; g++) for (let b = 0; b < 7; b++) if (r + g + b > 2 && r + g + b < 16) COLOURS.push([r * 42, g * 42, b * 42])
export const flatColour = (n) => COLOURS[(n * 137) % COLOURS.length]

/** How big the `n`th picture of a set is, before it is made small. */
export function sizeOf(kind, n) {
  if (kind === 'flat') return { w: 400, h: 800 }
  if (kind === 'wide') return { w: 960, h: 800 }
  const roll = dice(n)
  const h = Math.round(800 + roll() * 800)
  return { w: Math.round(h * (0.4 + roll() * 0.4)), h }
}

const svg = (w, h, inside) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${inside}</svg>`)

const flat = (n) =>
  svg(400, 800, `<g shape-rendering="crispEdges" fill="rgb(${flatColour(n)})"><ellipse cx="200" cy="120" rx="120" ry="120"/><path d="M160 200H240V250C340 250 400 300 400 380V560H330V420H310V800H215V580H185V800H90V420H70V560H0V380C0 300 60 250 160 250Z"/></g>`)

/** A character `w` by `h` that reaches all four edges and none of the corners. */
function character(n, w, h) {
  const roll = dice(n + 1000)
  const some = (a, b) => a + roll() * (b - a)
  const pick = (list) => list[Math.floor(roll() * list.length)]
  const hsl = (hue, s, l) => `hsl(${Math.round(hue)} ${Math.round(s)}% ${Math.round(l)}%)`
  const [cloth, trim, hair] = [some(0, 360), some(0, 360), some(0, 360)]
  const skin = pick(['#f6d3bd', '#e9b795', '#c68e6a', '#f9e0cf', '#9db7c9', '#cfd6dd'])
  const c = w / 2
  const head = Math.min(w * 0.36, h * 0.17)
  const ears = pick(['none', 'cat', 'antenna', 'hat'])
  const top = ears === 'none' ? 0 : head * 0.45
  const face = top + head * 1.08
  const neck = face + head * 0.85
  const waist = h * 0.7
  const hand = Math.min(w * 0.08, h * 0.035)
  const strokes = (count, one) => Array.from({ length: count }, one).join('')

  const above = {
    none: '',
    cat: [-1, 1].map((s) => `<path d="M${c + s * head * 0.95} ${face - head * 0.4}L${c + s * head * 0.75} 0L${c + s * head * 0.15} ${face - head * 0.9}Z" fill="${hsl(hair, 45, 34)}"/>`).join(''),
    antenna: `<rect x="${c - 5}" y="${head * 0.2}" width="10" height="${top}" fill="#7b8790"/><circle cx="${c}" cy="${head * 0.16}" r="${head * 0.16}" fill="${hsl(trim, 80, 55)}"/>`,
    hat: `<path d="M${c - head * 1.05} ${face - head * 0.45}Q${c} ${-top * 0.95} ${c + head * 1.05} ${face - head * 0.45}Z" fill="${hsl(trim, 60, 45)}"/><rect x="${c - head * 0.14}" y="0" width="${head * 0.28}" height="${head * 0.28}" rx="${head * 0.1}" fill="${hsl(trim, 60, 70)}"/>`,
  }[ears]
  const strands = strokes(40, () => {
    const x = some(-0.95, 0.95) * head
    return `<path d="M${c + x * 0.4} ${face - head * 0.95}Q${c + x} ${face - head * 0.6} ${c + x} ${face - some(0.1, 0.5) * head}" stroke="${hsl(hair + some(-14, 14), 45, some(18, 60))}" stroke-width="${some(4, 13)}" stroke-linecap="round" fill="none"/>`
  })
  const folds = strokes(36, () => `<path d="M${some(0.2, 0.8) * w} ${some(neck, waist)}q${some(-30, 30)} ${some(20, 80)} ${some(-20, 20)} ${some(60, 160)}" stroke="${hsl(cloth + some(-20, 20), 50, some(20, 85))}" stroke-opacity=".5" stroke-width="${some(2, 11)}" fill="none"/>`)
  const dots = strokes(22, () => `<circle cx="${some(0.2, 0.8) * w}" cy="${some(neck, waist)}" r="${some(4, 15)}" fill="${hsl(trim + some(-60, 60), 70, some(35, 85))}"/>`)
  const eye = (s) => {
    const x = c + s * head * 0.38
    return `<ellipse cx="${x}" cy="${face + head * 0.15}" rx="${head * 0.16}" ry="${head * 0.23}" fill="#fff"/><ellipse cx="${x}" cy="${face + head * 0.18}" rx="${head * 0.11}" ry="${head * 0.18}" fill="${hsl(trim, 70, 32)}"/><circle cx="${x + head * 0.04}" cy="${face + head * 0.1}" r="${head * 0.045}" fill="#fff"/><ellipse cx="${x + s * head * 0.18}" cy="${face + head * 0.46}" rx="${head * 0.13}" ry="${head * 0.07}" fill="#f08a80" fill-opacity=".5"/>`
  }
  const reach = some(0.44, 0.6) * h
  const arm = (s) => {
    const x = s < 0 ? hand : w - hand
    return `<path d="M${c + s * w * 0.2} ${neck + h * 0.05}Q${c + s * w * 0.42} ${neck + h * 0.05} ${x} ${reach}" stroke="url(#c)" stroke-width="${hand * 2}" stroke-linecap="round" fill="none"/><circle cx="${x}" cy="${reach}" r="${hand}" fill="${skin}"/>`
  }
  const leg = (s) => `<rect x="${c + s * w * 0.13 - w * 0.075}" y="${waist - h * 0.03}" width="${w * 0.15}" height="${h * 0.98 - waist}" fill="url(#p)"/><path d="M${c + s * w * 0.13 - w * 0.1} ${h}v${-h * 0.03}q${w * 0.1} ${-h * 0.04} ${w * 0.2} 0v${h * 0.03}Z" fill="${hsl(trim, 40, 24)}"/>`
  const hem = pick([0.3, 0.36, 0.42]) * w
  return svg(w, h, `<defs>
<linearGradient id="c" x2="1" y2="1"><stop stop-color="${hsl(cloth, 62, 72)}"/><stop offset=".5" stop-color="${hsl(cloth + 20, 58, 50)}"/><stop offset="1" stop-color="${hsl(cloth + 35, 60, 26)}"/></linearGradient>
<linearGradient id="p" x2="1" y2="1"><stop stop-color="${hsl(trim, 40, 55)}"/><stop offset="1" stop-color="${hsl(trim, 45, 20)}"/></linearGradient>
<radialGradient id="s" cx=".4" cy=".35" r=".8"><stop stop-color="#fff" stop-opacity=".5"/><stop offset="1" stop-color="#7a4030" stop-opacity=".35"/></radialGradient>
<clipPath id="k"><path id="b" d="M${c - w * 0.14} ${neck}H${c + w * 0.14}Q${c + w * 0.24} ${neck} ${c + w * 0.25} ${neck + h * 0.08}L${c + hem} ${waist}Q${c} ${waist + h * 0.05} ${c - hem} ${waist}L${c - w * 0.25} ${neck + h * 0.08}Q${c - w * 0.24} ${neck} ${c - w * 0.14} ${neck}Z"/></clipPath></defs>
${leg(-1)}${leg(1)}${arm(-1)}${arm(1)}
<g clip-path="url(#k)"><rect width="${w}" height="${h}" fill="url(#c)"/>${folds}${dots}</g>
<circle cx="${c}" cy="${face}" r="${head * 1.08}" fill="${hsl(hair, 45, 30)}"/>${above}
<circle cx="${c}" cy="${face + head * 0.12}" r="${head * 0.92}" fill="${skin}"/><circle cx="${c}" cy="${face + head * 0.12}" r="${head * 0.92}" fill="url(#s)"/>
${strands}${eye(-1)}${eye(1)}<path d="M${c - head * 0.18} ${face + head * 0.55}q${head * 0.18} ${head * 0.16} ${head * 0.36} 0" stroke="#7a2e2e" stroke-width="6" stroke-linecap="round" fill="none"/>`)
}

/** The picture made small as the school does: of less quality until it is light enough. */
export async function small(picture, size) {
  const { default: sharp } = await import('sharp')
  for (const quality of [60, 45, 30, 18]) {
    const out = await sharp(picture).resize({ height: size }).webp({ quality, alphaQuality: quality, effort: 6 }).toBuffer()
    if (out.length <= MOST_BYTES[size] || quality === 18) return out
  }
}

/** The `n`th picture of a set as its parent would hand it in, but for the clear edge around the figure. */
export async function original(kind, n) {
  if (kind === 'flat') return flat(n)
  const { default: sharp } = await import('sharp')
  const { w, h } = sizeOf(kind, n)
  const drawn = sharp(character(n, w, h))
  // Grain, or it would weigh less than a picture somebody painted.
  const grain = await sharp({ create: { width: w, height: h, channels: 3, background: '#808080', noise: { type: 'gaussian', mean: 128, sigma: 22 } } }).png().toBuffer()
  const alpha = await drawn.clone().ensureAlpha().extractChannel('alpha').toBuffer()
  const painted = await drawn.clone().removeAlpha().composite([{ input: grain, blend: 'soft-light' }]).removeAlpha().toBuffer()
  return sharp(painted).joinChannel(alpha).png().toBuffer()
}

/** The `n`th picture of a set, `size` high, as WebP. */
export async function picture(kind, n, size) {
  const file = `${cache}${kind}-${n}-${size}.webp`
  const kept = await readFile(file).catch(() => null)
  if (kept) return kept
  const drawn = await original(kind, n)
  await mkdir(cache, { recursive: true })
  const all = await Promise.all(SIZES.map(async (s) => [s, await small(drawn, s)]))
  for (const [s, made] of all) {
    const whole = `${cache}${kind}-${n}-${s}.webp`
    // Another mock school may be drawing the same one.
    await writeFile(`${whole}.${process.pid}`, made)
    await rename(`${whole}.${process.pid}`, whole).catch(() => {})
  }
  return all.find(([s]) => s === size)[1]
}

/** Draws the first so many of each set, `{ colour: 300 }`, that are not in the cache yet. */
export async function drawn(sets) {
  const waiting = Object.entries(sets).flatMap(([kind, count]) => Array.from({ length: count }, (_, n) => [kind, n]))
  await Promise.all(
    Array.from({ length: 8 }, async () => {
      while (waiting.length) await picture(...waiting.pop(), SIZES[0])
    }),
  )
}
