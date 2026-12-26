// The campus behind the homepage, as src/data/home-scene.json describes it: the pictures, where each layer lies in
// them, how far it moves, and the colours. The file comes from the assets repo (scripts/sync-assets.mjs).
//
// Colours can change with the file alone. Not everything can: what never comes into view is left out of the
// pictures, so a new `travel` or `tablet.left` needs new pictures; and the pictures for readers without script have
// spring's night colours and the lights painted in, so those three have to be made again when either changes.
import { SEASONS, type Season } from '../seasons/season'

export type Rgb = [r: number, g: number, b: number]
/** Back to front. The clouds move with the sky, which does not move at all. */
export const LAYERS = ['mtn', 'far', 'mid', 'near', 'fore'] as const
export type Layer = (typeof LAYERS)[number]
export type SetName = 'desktop' | 'phone'

export interface Picture {
  src: string
  bytes: number
  sha256: string
}

interface Strip {
  layer: Layer | 'cloud'
  sheetY: number
  height: number
  y: number
}

/** A strip of the lights: `stars` go on the sky, the others on a layer, first its `glow` and then the lit windows, its `core`. */
export interface LightStrip extends Omit<Strip, 'layer'> {
  layer: Layer | 'sky'
  kind: 'stars' | 'glow' | 'core'
}

/** What takes the place of one glow inside `rect` while the canvas is at most `maxViewWidth` wide. */
export interface Edge {
  layer: Layer
  kind: 'glow'
  maxViewWidth: number
  rect: [x: number, y: number, width: number, height: number]
  sheetAt: [x: number, y: number]
}

interface Glow {
  center: [number, number]
  falloff: number
  amount: number
}

interface SetSky {
  dayLimit: number
  nightLimit: number
  sun: Glow & { radius: number }
  moonGlow: Glow
}

/** How day's colours become night's: times `scale`, plus `add`, the latter out of 255. */
export interface Tone {
  scale: Rgb
  add: Rgb
}

/** `P` is a picture: with its size and SHA-256 in the file, only its address on the page. */
interface SceneSet<P> {
  size: [number, number]
  approved: [x: number, y: number, width: number, height: number]
  travelUnit: number
  travel: Record<Layer, number>
  strips: Strip[]
  lights: LightStrip[]
  edge?: Edge
  sky: SetSky
  images: Record<Season | 'hero' | 'lights', P>
}

interface Tablet<P> {
  onlyAtScale: number
  left: Record<Layer | 'sky', number>
  centerBelow: number
  heroDrop: number
  images: { hero: P }
}

export interface Frame {
  phoneMaxWidth: number
  tabletMaxWidth: number
  phoneBase: number
  minScale: number
  fullWidth: number
  fullHeight: number
  shortHeight: number
  shortMinScale: number
}

interface Scene<P> {
  frame: Frame
  sets: Record<SetName, SceneSet<P>> & { tablet: Tablet<P> }
  sky: {
    dither: number[][]
    dayStep: number
    nightStep: number
    glowRadius: number
    seasons: Record<Season, { day: [Rgb, Rgb]; night: [Rgb, Rgb]; sunlight: Rgb }>
    moonlight: Rgb
  }
  night: { selfMultiply: number; gain: number; offset: number; seasons: Record<Season, Tone>; haze: Record<Layer, number>; hero: Tone }
  veil: { day: Rgb; night: Rgb; opacity: number; fadeFromWidth: number; solidHalfWidth: number; clearHalfWidth: number }
}

/** What the page's script draws the campus by. */
export type SceneConfig = Scene<string>

type Still = { heroNight: Picture; static: Picture }
/** The whole file, as far as this site reads it. */
export type Manifest = Scene<Picture> & {
  sets: Record<SetName | 'tablet', { images: Still }>
}

const VERSION = 1

/** The file, or an error that says what is wrong with it: a build must not go out with half a campus. */
export function readManifest(data: unknown): Manifest {
  const at = (path: string): unknown =>
    path.split('.').reduce<unknown>((o, key) => (o && typeof o === 'object' ? (o as Record<string, unknown>)[key] : undefined), data)
  const need = (path: string, ok: (v: unknown) => boolean) => {
    if (!ok(at(path))) throw new Error(`home-scene.json: ${path} is missing or wrong`)
  }
  const number = (v: unknown) => typeof v === 'number' && Number.isFinite(v)
  const numbers = (n: number) => (v: unknown) => Array.isArray(v) && v.length === n && v.every(number)
  const colours = (v: unknown) => Array.isArray(v) && v.length === 2 && v.every(numbers(3))
  const picture = (v: unknown) => {
    const p = v as Picture | undefined
    const mark = /^home-scene\/[a-z-]+\.([0-9a-f]{8})\.webp$/.exec(p?.src ?? '')?.[1]
    return mark !== undefined && number(p?.bytes) && /^[0-9a-f]{64}$/.test(p?.sha256 ?? '') && p!.sha256.startsWith(mark)
  }

  /** Every glow comes before the lit windows of its layer, and lies on that layer's strip. */
  const lights = (set: string) => (v: unknown) => {
    if (!Array.isArray(v) || v[0]?.kind !== 'stars' || v[0].layer !== 'sky') return false
    const strips = at(`sets.${set}.strips`) as Strip[]
    return v.slice(1).every((l: LightStrip, i) => {
      const under = strips.find((s) => s.layer === l?.layer)
      return (
        under !== undefined && under.layer !== 'cloud' && l.y >= under.y && l.y + l.height <= under.y + under.height &&
        (l.kind === 'glow' ? !v.slice(1, i + 1).some((o: LightStrip) => o.layer === l.layer) : l.kind === 'core')
      )
    })
  }
  const tone = (path: string) => {
    for (const key of ['scale', 'add']) need(`${path}.${key}`, numbers(3))
  }

  need('version', (v) => v === VERSION)
  for (const key of ['phoneMaxWidth', 'tabletMaxWidth', 'phoneBase', 'minScale', 'fullWidth', 'fullHeight', 'shortHeight', 'shortMinScale'])
    need(`frame.${key}`, number)
  for (const set of ['desktop', 'phone']) {
    need(`sets.${set}.size`, numbers(2))
    need(`sets.${set}.approved`, numbers(4))
    need(`sets.${set}.travelUnit`, number)
    for (const layer of LAYERS) need(`sets.${set}.travel.${layer}`, number)
    need(`sets.${set}.strips`, (v) => Array.isArray(v) && v.map((s) => s?.layer).join() === ['cloud', ...LAYERS].join())
    for (let i = 0; i <= LAYERS.length; i++) for (const key of ['sheetY', 'height', 'y']) need(`sets.${set}.strips.${i}.${key}`, number)
    need(`sets.${set}.lights`, lights(set))
    for (const i of (at(`sets.${set}.lights`) as LightStrip[]).keys()) for (const key of ['sheetY', 'height', 'y']) need(`sets.${set}.lights.${i}.${key}`, number)
    for (const key of ['dayLimit', 'nightLimit']) need(`sets.${set}.sky.${key}`, number)
    need(`sets.${set}.sky.moonGlow.center`, numbers(2))
    for (const key of ['falloff', 'amount']) need(`sets.${set}.sky.moonGlow.${key}`, number)
    need(`sets.${set}.sky.sun.center`, numbers(2))
    for (const key of ['radius', 'falloff', 'amount']) need(`sets.${set}.sky.sun.${key}`, number)
    for (const name of [...SEASONS, 'hero', 'lights']) need(`sets.${set}.images.${name}`, picture)
  }
  need('sets.desktop.edge', (v) => (at('sets.desktop.lights') as LightStrip[]).some((l) => l.kind === 'glow' && l.layer === (v as Edge | undefined)?.layer && l.kind === (v as Edge).kind))
  need('sets.desktop.edge.maxViewWidth', number)
  need('sets.desktop.edge.rect', numbers(4))
  need('sets.desktop.edge.sheetAt', numbers(2))
  for (const key of ['onlyAtScale', 'centerBelow', 'heroDrop', 'left.sky', ...LAYERS.map((l) => `left.${l}`)]) need(`sets.tablet.${key}`, number)
  need('sets.tablet.images.hero', picture)
  for (const set of ['desktop', 'tablet', 'phone']) for (const name of ['heroNight', 'static']) need(`sets.${set}.images.${name}`, picture)
  need('sky.dither', (v) => Array.isArray(v) && v.length === 4 && v.every(numbers(4)))
  for (const key of ['dayStep', 'nightStep', 'glowRadius']) need(`sky.${key}`, number)
  for (const season of SEASONS) {
    for (const key of ['day', 'night']) need(`sky.seasons.${season}.${key}`, colours)
    need(`sky.seasons.${season}.sunlight`, numbers(3))
  }
  need('sky.moonlight', numbers(3))
  for (const key of ['selfMultiply', 'gain', 'offset', ...LAYERS.map((l) => `haze.${l}`)]) need(`night.${key}`, number)
  for (const season of SEASONS) tone(`night.seasons.${season}`)
  tone('night.hero')
  for (const key of ['day', 'night']) need(`veil.${key}`, numbers(3))
  for (const key of ['opacity', 'fadeFromWidth', 'solidHalfWidth', 'clearHalfWidth']) need(`veil.${key}`, number)
  return data as Manifest
}

/** Every picture the file names, once each. */
export function picturesOf({ sets }: Manifest): Picture[] {
  const all = Object.values(sets).flatMap((set) => Object.values(set.images) as Picture[])
  return [...new Map(all.map((p) => [p.src, p])).values()]
}

/** The part the page's script needs. The page carries it, so it is only that. */
export function pageConfig({ frame, sets, sky, night, veil }: Manifest): SceneConfig {
  const set = ({ size, approved, travelUnit, travel, strips, lights, edge, sky: { dayLimit, nightLimit, sun, moonGlow }, images }: SceneSet<Picture>): SceneSet<string> => ({
    size, approved, travelUnit, travel, strips, lights, edge,
    sky: { dayLimit, nightLimit, sun, moonGlow },
    images: Object.fromEntries([...SEASONS, 'hero' as const, 'lights' as const].map((name) => [name, `/${images[name].src}`])) as Record<Season | 'hero' | 'lights', string>,
  })
  const { onlyAtScale, left, centerBelow, heroDrop, images } = sets.tablet
  const { selfMultiply, gain, offset, seasons, haze, hero } = night
  return {
    frame,
    sets: {
      desktop: set(sets.desktop),
      phone: set(sets.phone),
      tablet: { onlyAtScale, left, centerBelow, heroDrop, images: { hero: `/${images.hero.src}` } },
    },
    sky,
    night: { selfMultiply, gain, offset, seasons, haze, hero },
    veil,
  }
}
