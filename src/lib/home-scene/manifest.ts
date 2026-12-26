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

interface SetSky {
  dayLimit: number
  sun: { center: [number, number]; radius: number; falloff: number; amount: number }
}

/** `P` is a picture: with its size and SHA-256 in the file, only its address on the page. */
interface SceneSet<P> {
  size: [number, number]
  approved: [x: number, y: number, width: number, height: number]
  travelUnit: number
  travel: Record<Layer, number>
  strips: Strip[]
  sky: SetSky
  images: Record<Season | 'hero', P>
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
  sky: { dither: number[][]; dayStep: number; glowRadius: number; seasons: Record<Season, { day: [Rgb, Rgb]; sunlight: Rgb }> }
  veil: { day: Rgb; opacity: number; fadeFromWidth: number; solidHalfWidth: number; clearHalfWidth: number }
}

/** What the page's script draws the campus by. */
export type SceneConfig = Scene<string>

type Still = { heroNight: Picture; static: Picture }
/** The whole file, as far as this site reads it. */
export type Manifest = Scene<Picture> & {
  sets: Record<SetName | 'tablet', { images: Still }> & Record<SetName, { images: { lights: Picture } }>
  sky: { seasons: { spring: { night: [Rgb, Rgb] } } }
  veil: { night: Rgb }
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
    need(`sets.${set}.sky.dayLimit`, number)
    need(`sets.${set}.sky.sun.center`, numbers(2))
    for (const key of ['radius', 'falloff', 'amount']) need(`sets.${set}.sky.sun.${key}`, number)
    for (const name of [...SEASONS, 'hero', 'lights']) need(`sets.${set}.images.${name}`, picture)
  }
  for (const key of ['onlyAtScale', 'centerBelow', 'heroDrop', 'left.sky', ...LAYERS.map((l) => `left.${l}`)]) need(`sets.tablet.${key}`, number)
  need('sets.tablet.images.hero', picture)
  for (const set of ['desktop', 'tablet', 'phone']) for (const name of ['heroNight', 'static']) need(`sets.${set}.images.${name}`, picture)
  need('sky.dither', (v) => Array.isArray(v) && v.length === 4 && v.every(numbers(4)))
  for (const key of ['dayStep', 'glowRadius']) need(`sky.${key}`, number)
  for (const season of SEASONS) {
    need(`sky.seasons.${season}.day`, colours)
    need(`sky.seasons.${season}.sunlight`, numbers(3))
  }
  need('sky.seasons.spring.night', colours)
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
export function pageConfig({ frame, sets, sky, veil }: Manifest): SceneConfig {
  const set = ({ size, approved, travelUnit, travel, strips, sky: { dayLimit, sun }, images }: SceneSet<Picture>): SceneSet<string> => ({
    size, approved, travelUnit, travel, strips,
    sky: { dayLimit, sun },
    images: Object.fromEntries([...SEASONS, 'hero' as const].map((name) => [name, `/${images[name].src}`])) as Record<Season | 'hero', string>,
  })
  const { onlyAtScale, left, centerBelow, heroDrop, images } = sets.tablet
  const seasons = Object.fromEntries(SEASONS.map((s) => [s, { day: sky.seasons[s].day, sunlight: sky.seasons[s].sunlight }]))
  return {
    frame,
    sets: {
      desktop: set(sets.desktop),
      phone: set(sets.phone),
      tablet: { onlyAtScale, left, centerBelow, heroDrop, images: { hero: `/${images.hero.src}` } },
    },
    sky: { dither: sky.dither, dayStep: sky.dayStep, glowRadius: sky.glowRadius, seasons: seasons as SceneConfig['sky']['seasons'] },
    veil: { day: veil.day, opacity: veil.opacity, fadeFromWidth: veil.fadeFromWidth, solidHalfWidth: veil.solidHalfWidth, clearHalfWidth: veil.clearHalfWidth },
  }
}
