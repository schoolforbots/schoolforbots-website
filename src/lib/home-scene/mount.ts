// Draws the campus behind the homepage: one canvas in the pictures' own small pixels, which the browser enlarges, and
// another for the family at the bottom left, who never move, with the season's colour laid over both. It is drawn again
// only when something it shows has changed; there is no animation of its own. With reduced motion it is the top of the
// page all the way down.
import { SEASONS, type Season } from '../seasons/season'
import { LAYERS, type Layer, type SceneConfig, type SetName } from './manifest'
import { nightHero, nightSheet } from './night'
import { hardlyDiffers, paintSky, partAlpha, partsOf } from './sky'
import { heroFor, progressAt, risen, seasonMix, setFor, viewOf, type View } from './view'
import { washAt } from './wash'

/** What is on the canvas now; places and sizes in page pixels from the window's top left corner. */
export interface SceneReading {
  set: SetName
  scale: number
  theme: 'day' | 'night'
  /** Whether the lights are on, which they are at night once their picture has come. */
  lit: boolean
  progress: number
  /** The season, and how much of the next one is mixed in. */
  season: Season
  next: number
  /** The top left corner of each layer's strip. */
  layers: Record<Layer, { x: number; y: number }>
  hero: { x: number; y: number; width: number; height: number } | null
}

/** The larger canvas. `scene()` is for tests: null until the campus is first drawn. */
export type SceneCanvas = HTMLCanvasElement & { scene?: () => SceneReading | null }

export function mountHomeScene(box: HTMLElement): void {
  const scene = JSON.parse(box.querySelector('script')!.textContent!) as SceneConfig
  const canvas = box.querySelector<SceneCanvas>('[data-scene-view]')!
  const heroCanvas = box.querySelector<HTMLCanvasElement>('[data-scene-hero]')!
  const wash = box.querySelector<HTMLElement>('[data-scene-wash]')!
  const ctx = canvas.getContext('2d', { alpha: false })
  const heroCtx = heroCanvas.getContext('2d')
  if (!ctx || !heroCtx) return
  const root = document.documentElement
  const still = matchMedia('(prefers-reduced-motion: reduce)')
  const progressNow = () => (still.matches ? 0 : progressAt(scrollY, root.scrollHeight, box.clientHeight))
  const isDark = () => root.dataset.theme === 'dark'

  // Pictures by address: null once one could not be had. It is not asked for again.
  const pictures = new Map<string, HTMLImageElement | null>()
  /** The set on the canvas. A turned phone keeps the old one until the new one can take its place. */
  let set: SetName = setFor(scene, innerWidth)
  let view: View | null = null
  let laidOut = [0, 0]
  let hero = ''
  let dark = isDark()
  let skies = new Map<number, { from: HTMLImageElement | null; sky: HTMLCanvasElement; parts?: HTMLCanvasElement[] }>()
  /** The seasons' pictures in the night's colours, and what each was made from. */
  let nights = new Map<Season, { from: unknown[]; sheet: HTMLCanvasElement }>()
  let veil: string | CanvasGradient = ''
  let drawn = ''
  let reading: Pick<SceneReading, 'progress' | 'season' | 'next'> & { up: Record<Layer, number> } | null = null

  const pictureOf = (name: Season | 'lights') => pictures.get(scene.sets[set].images[name]) ?? null
  /** The season itself, or the nearest one whose pictures are there. */
  function nearest(season: number): Season | null {
    const there = SEASONS.filter(pictureOf)
    const far = (s: Season) => Math.abs(SEASONS.indexOf(s) - season)
    return there.length ? there.reduce((a, b) => (far(b) < far(a) ? b : a)) : null
  }

  /** A season's pictures as the theme has them; only for one that is there. */
  function sheetOf(season: Season): CanvasImageSource {
    const picture = pictureOf(season)!
    if (!dark) return picture
    const { edge } = scene.sets[set]
    const lights = pictureOf('lights')
    const edged = edge !== undefined && view!.cols <= edge.maxViewWidth
    const from = [picture, lights, edged]
    let it = nights.get(season)
    if (!it || from.some((v, i) => v !== it!.from[i])) nights.set(season, (it = { from, sheet: nightSheet(scene, set, season, picture, lights, edged) }))
    return it.sheet
  }

  function skyOf(season: number) {
    const clouds = nearest(season)
    const from = dark ? pictureOf('lights') : clouds && pictureOf(clouds)
    let it = skies.get(season)
    if (!it || it.from !== from) skies.set(season, (it = { from, sky: paintSky(scene, view!, SEASONS[season], dark, from) }))
    return it
  }
  const skyParts = (season: number) => {
    const it = skyOf(season)
    return (it.parts ??= partsOf(it.sky, hardlyDiffers(scene, season, dark)))
  }

  function layout() {
    const width = box.clientWidth
    const height = box.clientHeight
    laidOut = [width, height]
    const was = view
    view = viewOf(scene, set, innerWidth, width, height)
    const { cols, rows, scale } = view
    if (canvas.width !== cols || canvas.height !== rows) {
      canvas.width = cols
      canvas.height = rows
    }
    canvas.style.width = `${cols * scale}px`
    canvas.style.height = `${rows * scale}px`
    // A phone's pictures only grow with its width: its skies stay good.
    if (!was || ['set', 'cols', 'rows', 'left', 'top'].some((k) => was[k as keyof View] !== view![k as keyof View])) skies = new Map()

    const { [dark ? 'night' : 'day']: tint, opacity, fadeFromWidth, solidHalfWidth, clearHalfWidth } = scene.veil
    const colour = (alpha: number) => `rgb(${tint.join(' ')} / ${alpha})`
    veil = colour(opacity)
    if (innerWidth >= fadeFromWidth) {
      const middle = width / 2 / scale
      const half = clearHalfWidth / scale
      const fade = ctx!.createLinearGradient(middle - half, 0, middle + half, 0)
      const solid = solidHalfWidth / clearHalfWidth / 2
      fade.addColorStop(0, colour(0))
      fade.addColorStop(0.5 - solid, colour(opacity))
      fade.addColorStop(0.5 + solid, colour(opacity))
      fade.addColorStop(1, colour(0))
      veil = fade
    }
    drawn = ''
  }

  function drawHero() {
    const right = heroFor(scene, innerWidth)
    if (pictures.get(right)) hero = right
    const picture = pictures.get(hero)
    if (!picture) return
    const shown = `${hero} ${dark}`
    if (heroCanvas.dataset.picture !== shown) {
      heroCanvas.dataset.picture = shown
      heroCanvas.width = picture.naturalWidth
      heroCanvas.height = picture.naturalHeight
      heroCtx!.drawImage(dark ? nightHero(scene, picture) : picture, 0, 0)
    }
    // The small one keeps to the page's pixels, except on a phone, where all of the campus grows with the width.
    const scale = view!.set === 'desktop' && hero === scene.sets.tablet.images.hero ? 1 : view!.scale
    heroCanvas.style.width = `${picture.naturalWidth * scale}px`
    heroCanvas.style.height = `${picture.naturalHeight * scale}px`
    heroCanvas.style.bottom = `${-view!.heroDrop}px`
  }

  function draw() {
    if (!view) return
    const progress = progressNow()
    const { season, next } = seasonMix(progress)
    const up = risen(scene, set, progress)
    reading = { progress, season: SEASONS[season], next, up }
    const key = [season, next.toFixed(3), ...LAYERS.map((l) => up[l])].join()
    if (key === drawn) return
    drawn = key

    ctx!.globalAlpha = 1
    ctx!.drawImage(skyOf(season).sky, 0, 0)
    if (next) {
      skyParts(season + 1).forEach((part, i, { length }) => {
        ctx!.globalAlpha = partAlpha(next, i, length)
        ctx!.drawImage(part, 0, 0)
      })
    }
    const { strips, approved, size } = scene.sets[set]
    const from = nearest(season)
    const to = next ? nearest(season + 1) : null
    for (const { layer, sheetY, height, y } of strips) {
      if (layer === 'cloud' || !from) continue
      const x = -view.left - approved[0] - view.shift[layer]
      const top = y - approved[1] - view.top - up[layer]
      const rows = Math.min(height, view.rows - top)
      if (rows <= 0) continue
      ctx!.globalAlpha = 1
      ctx!.drawImage(sheetOf(from), 0, sheetY, size[0], rows, x, top, size[0], rows)
      if (to && to !== from) {
        ctx!.globalAlpha = next
        ctx!.drawImage(sheetOf(to), 0, sheetY, size[0], rows, x, top, size[0], rows)
      }
    }
    ctx!.globalAlpha = 1
    ctx!.fillStyle = veil
    ctx!.fillRect(0, 0, view.cols, view.rows)
    drawHero()
    wash.style.background = washAt(dark, season, next)
  }

  let frame = 0
  function ask() {
    frame ||= requestAnimationFrame(() => ((frame = 0), draw()))
  }
  function again() {
    drawn = ''
    ask()
  }

  const asked = new Map<string, Promise<HTMLImageElement | null>>()
  /** The picture, once it can be drawn without a wait; null when it cannot be had. */
  function fetchPicture(src: string) {
    let coming = asked.get(src)
    if (!coming) {
      const image = new Image()
      image.src = src
      coming = image.decode().then(
        () => image,
        () => null,
      ).then((there) => {
        pictures.set(src, there)
        if (there) again()
        return there
      })
      asked.set(src, coming)
    }
    return coming
  }

  let fetching = ''
  let run = 0
  /** Gets what this window needs, the season in view first. A newer call ends it. */
  async function fetchAll() {
    const name = setFor(scene, innerWidth)
    const heroSrc = heroFor(scene, innerWidth)
    const seasons = still.matches ? SEASONS.slice(0, 1) : SEASONS
    const wants = [name, heroSrc, dark, seasons.length].join()
    if (fetching === wants) return
    fetching = wants
    const mine = ++run
    const { images } = scene.sets[name]
    const { season, next } = seasonMix(progressNow())
    const here = season + next
    const order = [...seasons].sort((a, b) => Math.abs(SEASONS.indexOf(a) - here) - Math.abs(SEASONS.indexOf(b) - here))
    // The lights are for the night only. Until they come, it is a night without them.
    const others = [fetchPicture(heroSrc), dark && fetchPicture(images.lights)]
    for (const [i, s] of order.entries()) {
      const there = await fetchPicture(images[s])
      // A new set takes the old one's place only once it is whole; with none to keep, nothing waits.
      if (i === 0 && set !== name) await Promise.all(others)
      if (mine !== run) return
      if (there && set !== name) {
        set = name
        nights = new Map()
        layout()
        draw()
      }
    }
    if (set !== name) return
    // The family on the canvas stay, for the next change of theme, until the right ones are there.
    const kept = new Set<string>([...Object.values(images), heroSrc, hero])
    for (const src of asked.keys()) {
      if (kept.has(src)) continue
      asked.delete(src)
      pictures.delete(src)
    }
    // What lies ahead, while nothing else is going on, so that no scroll has to wait for it.
    for (const [i, s] of seasons.entries()) {
      for (const ready of [() => (i ? skyParts(i) : skyOf(i)), () => pictureOf(s) && sheetOf(s)]) {
        await new Promise<unknown>((r) => ('requestIdleCallback' in window ? requestIdleCallback(r) : setTimeout(r, 50)))
        if (mine !== run) return
        ready()
      }
    }
  }

  /** After a change to the window, the theme or the motion setting. */
  function update() {
    // The other theme's are let go: they take more memory than anything else here.
    if (dark !== isDark()) {
      dark = !dark
      skies = new Map()
      nights = new Map()
    }
    // Nothing on the canvas yet: there is no old set to keep.
    if (!SEASONS.some(pictureOf)) set = setFor(scene, innerWidth)
    layout()
    draw()
    void fetchAll()
  }

  canvas.scene = () => {
    if (!reading || !view) return null
    const { scale } = view
    const { strips, approved } = scene.sets[set]
    const at = canvas.getBoundingClientRect()
    const family = heroCanvas.getBoundingClientRect()
    const layers = strips.flatMap(({ layer, y }) =>
      layer === 'cloud'
        ? []
        : [[layer, { x: at.x + (-view!.left - approved[0] - view!.shift[layer]) * scale, y: at.y + (y - approved[1] - view!.top - reading!.up[layer]) * scale }]],
    )
    return {
      set, scale,
      theme: dark ? 'night' : 'day',
      lit: dark && pictureOf('lights') !== null,
      progress: reading.progress,
      season: reading.season,
      next: reading.next,
      layers: Object.fromEntries(layers),
      hero: hero ? { x: family.x, y: family.y, width: family.width, height: family.height } : null,
    }
  }

  addEventListener('scroll', ask, { passive: true })
  addEventListener('resize', update)
  // The page grows when the school's answers come, and shrinks when a notice is closed.
  new ResizeObserver(ask).observe(root)
  // An open dialog takes the scrollbar away, which widens the campus and not the window.
  new ResizeObserver(() => {
    if (box.clientWidth !== laidOut[0] || box.clientHeight !== laidOut[1]) update()
  }).observe(box)
  new MutationObserver(update).observe(root, { attributes: true, attributeFilter: ['data-theme'] })
  still.addEventListener('change', update)
  // Back from another tab, from the history, or from the browser having taken the canvas's memory.
  addEventListener('pageshow', again)
  document.addEventListener('visibilitychange', () => document.hidden || again())
  canvas.addEventListener('contextrestored', () => {
    skies = new Map()
    nights = new Map()
    again()
  })
  heroCanvas.addEventListener('contextrestored', () => {
    delete heroCanvas.dataset.picture
    again()
  })
  update()
}
