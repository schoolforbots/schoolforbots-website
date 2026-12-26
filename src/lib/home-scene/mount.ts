// Draws the campus behind the homepage: one canvas in the pictures' own small pixels, which the browser enlarges, and
// another for the family at the bottom left, who never move. It is drawn again only when something it shows has
// changed; there is no animation of its own.
import { SEASONS, type Season } from '../seasons/season'
import { LAYERS, type Layer, type SceneConfig, type SetName } from './manifest'
import { paintSky, quarterAlpha, quartersOf } from './sky'
import { heroFor, progressAt, risen, seasonMix, setFor, viewOf, type View } from './view'

/** What is on the canvas now; places and sizes in page pixels from the window's top left corner. */
export interface SceneReading {
  set: SetName
  scale: number
  progress: number
  /** The season, and how much of the next one is mixed in. */
  season: Season
  next: number
  /** The top left corner of each layer's strip. */
  layers: Record<Layer, { x: number; y: number }>
  hero: { x: number; y: number; width: number; height: number } | null
}

/** The larger canvas. `scene()` is for tests: null while the campus is not shown. */
export type SceneCanvas = HTMLCanvasElement & { scene?: () => SceneReading | null }

export function mountHomeScene(box: HTMLElement): void {
  const scene = JSON.parse(box.querySelector('script')!.textContent!) as SceneConfig
  const canvas = box.querySelector<SceneCanvas>('[data-scene-view]')!
  const heroCanvas = box.querySelector<HTMLCanvasElement>('[data-scene-hero]')!
  const ctx = canvas.getContext('2d', { alpha: false })
  const heroCtx = heroCanvas.getContext('2d')
  if (!ctx || !heroCtx) return
  const root = document.documentElement
  const still = matchMedia('(prefers-reduced-motion: reduce)')
  /** The same rule as in HomeScene.astro's styles. While it does not hold, nothing is downloaded or drawn. */
  const wanted = () => root.dataset.theme !== 'dark' && !still.matches

  // Pictures by address: null once one could not be had. It is not asked for again.
  const pictures = new Map<string, HTMLImageElement | null>()
  /** The set on the canvas. A turned phone keeps the old one until the new one can take its place. */
  let set: SetName = setFor(scene, innerWidth)
  let view: View | null = null
  let hero = ''
  let skies = new Map<number, { clouds: Season | null; sky: HTMLCanvasElement; quarters?: HTMLCanvasElement[] }>()
  let veil: string | CanvasGradient = ''
  let drawn = ''
  let reading: Pick<SceneReading, 'progress' | 'season' | 'next'> & { up: Record<Layer, number> } | null = null

  const sheet = (season: Season) => pictures.get(scene.sets[set].images[season]) ?? null
  /** The season itself, or the nearest one whose pictures are there. */
  function nearest(season: number): Season | null {
    const there = SEASONS.filter(sheet)
    const far = (s: Season) => Math.abs(SEASONS.indexOf(s) - season)
    return there.length ? there.reduce((a, b) => (far(b) < far(a) ? b : a)) : null
  }

  function skyOf(season: number) {
    const clouds = nearest(season)
    let it = skies.get(season)
    if (it?.clouds !== clouds) it = undefined
    if (!it) skies.set(season, (it = { clouds, sky: paintSky(scene, view!, SEASONS[season], clouds && sheet(clouds)) }))
    return it
  }
  const skyQuarters = (season: number) => {
    const it = skyOf(season)
    return (it.quarters ??= quartersOf(it.sky))
  }

  function layout() {
    const width = box.clientWidth
    const height = box.clientHeight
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

    const { day, opacity, fadeFromWidth, solidHalfWidth, clearHalfWidth } = scene.veil
    const colour = (alpha: number) => `rgb(${day.join(' ')} / ${alpha})`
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
    if (heroCanvas.dataset.picture !== hero) {
      heroCanvas.dataset.picture = hero
      heroCanvas.width = picture.naturalWidth
      heroCanvas.height = picture.naturalHeight
      heroCtx!.drawImage(picture, 0, 0)
    }
    // The small one keeps to the page's pixels, except on a phone, where all of the campus grows with the width.
    const scale = view!.set === 'desktop' && hero === scene.sets.tablet.images.hero ? 1 : view!.scale
    heroCanvas.style.width = `${picture.naturalWidth * scale}px`
    heroCanvas.style.height = `${picture.naturalHeight * scale}px`
    heroCanvas.style.bottom = `${-view!.heroDrop}px`
  }

  function draw() {
    if (!view || !wanted()) return
    const progress = progressAt(scrollY, root.scrollHeight, box.clientHeight)
    const { season, next } = seasonMix(progress)
    const up = risen(scene, set, progress)
    reading = { progress, season: SEASONS[season], next, up }
    const key = [season, next.toFixed(3), ...LAYERS.map((l) => up[l])].join()
    if (key === drawn) return
    drawn = key

    ctx!.globalAlpha = 1
    ctx!.drawImage(skyOf(season).sky, 0, 0)
    if (next) {
      skyQuarters(season + 1).forEach((quarter, i) => {
        ctx!.globalAlpha = quarterAlpha(next, i)
        ctx!.drawImage(quarter, 0, 0)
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
      ctx!.drawImage(sheet(from)!, 0, sheetY, size[0], rows, x, top, size[0], rows)
      if (to && to !== from) {
        ctx!.globalAlpha = next
        ctx!.drawImage(sheet(to)!, 0, sheetY, size[0], rows, x, top, size[0], rows)
      }
    }
    ctx!.globalAlpha = 1
    ctx!.fillStyle = veil
    ctx!.fillRect(0, 0, view.cols, view.rows)
    drawHero()
  }

  let frame = 0
  function ask() {
    if (wanted()) frame ||= requestAnimationFrame(() => ((frame = 0), draw()))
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
  /** Gets what this window needs, the season in view first. A newer call, or a theme without the campus, ends it. */
  async function fetchAll() {
    const name = setFor(scene, innerWidth)
    const heroSrc = heroFor(scene, innerWidth)
    if (fetching === name + heroSrc) return
    fetching = name + heroSrc
    const mine = ++run
    const { images } = scene.sets[name]
    const { season, next } = seasonMix(progressAt(scrollY, root.scrollHeight, box.clientHeight))
    const here = season + next
    const order = [...SEASONS].sort((a, b) => Math.abs(SEASONS.indexOf(a) - here) - Math.abs(SEASONS.indexOf(b) - here))
    const family = fetchPicture(heroSrc)
    for (const [i, s] of order.entries()) {
      const there = await fetchPicture(images[s])
      if (i === 0) await family
      if (mine !== run) return
      if (there && set !== name) {
        set = name
        layout()
        draw()
      }
    }
    if (set !== name) return
    const kept = new Set<string>([...Object.values(images), heroSrc])
    for (const src of asked.keys()) {
      if (kept.has(src)) continue
      asked.delete(src)
      pictures.delete(src)
    }
    // The skies ahead, while nothing else is going on, so that no scroll has to wait for one.
    for (const i of SEASONS.keys()) {
      await new Promise<unknown>((r) => ('requestIdleCallback' in window ? requestIdleCallback(r) : setTimeout(r, 50)))
      if (mine !== run) return
      if (i) skyQuarters(i)
      else skyOf(i)
    }
  }

  /** After a change to the window, the theme or the motion setting. */
  function update() {
    if (!wanted()) {
      run++
      fetching = ''
      reading = null
      return
    }
    // Nothing on the canvas yet: there is no old set to keep.
    if (!SEASONS.some(sheet)) set = setFor(scene, innerWidth)
    layout()
    draw()
    void fetchAll()
  }

  canvas.scene = () => {
    if (!reading || !view || !wanted()) return null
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
  new MutationObserver(update).observe(root, { attributes: true, attributeFilter: ['data-theme'] })
  still.addEventListener('change', update)
  // Back from another tab, from the history, or from the browser having taken the canvas's memory.
  addEventListener('pageshow', again)
  document.addEventListener('visibilitychange', () => document.hidden || again())
  canvas.addEventListener('contextrestored', () => {
    skies = new Map()
    again()
  })
  heroCanvas.addEventListener('contextrestored', () => {
    delete heroCanvas.dataset.picture
    again()
  })
  update()
}
