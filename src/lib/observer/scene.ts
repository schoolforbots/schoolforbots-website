import { site } from '../../config/site'
import assets from '../../data/school-assets.json'
import { look } from '../live/look'
import { participantLegend } from '../ui/participant-legend'
import type { Box, Focus, Scene } from './protocol'

const backgrounds = new Map<string, { width: number; height: number; image: string }>()
for (const [key, place] of Object.entries({ campus: assets.campus, ...assets.rooms })) {
  if (typeof place === 'string') continue
  for (const [period, variant] of Object.entries(place.scenes)) {
    backgrounds.set(key + '-' + period, { width: place.width, height: place.height, image: variant.image })
  }
}
const sprites = new Map(
  Object.entries({ ...assets.aiTypes, ...assets.characters }).map(([name, type]) => [name, type.avatars[0].image]),
)

// The SVG viewport fits this union on both axes, including after rotation or text reflow.
export function shot(scene: Scene, focus: Focus): Box {
  const boxes = [focus.box]
  for (const a of scene.actors) {
    if (!focus.targets.includes(a.ref)) continue
    boxes.push(a.box, { ...a.box, x: a.anchor.x + a.offset.x, y: a.anchor.y + a.offset.y })
  }
  const x = Math.min(...boxes.map((b) => b.x))
  const y = Math.min(...boxes.map((b) => b.y))
  const width = Math.max(...boxes.map((b) => b.x + b.width)) - x
  const height = Math.max(...boxes.map((b) => b.y + b.height)) - y
  const pad = Math.min(width, height) * 0.12
  const left = Math.max(0, x - pad)
  const top = Math.max(0, y - pad)
  return {
    x: left,
    y: top,
    width: Math.min(scene.width, x + width + pad) - left,
    height: Math.min(scene.height, y + height + pad) - top,
  }
}

export async function legend(scene: Scene, focus: Focus) {
  if (scene.layout !== 'legend') return
  if (scene.manifestVersion !== String(assets.version)) throw Error('manifest')
  const entries = scene.participants.map(({ ref, label, sprite }) => {
    if (!sprites.has(sprite)) throw Error('sprite')
    const kind = sprite === 'teacher' || sprite === 'sparring' || sprite === 'anonymous' ? sprite : 'student'
    return {
      label,
      look: look({ kind, aiType: sprite, avatar: null }),
      anonymous: kind === 'anonymous',
      featured: focus.targets.includes(ref),
    }
  })
  const panel = participantLegend(scene.placeLabel, scene.activityLabel, entries)
  await Promise.all(Array.from(panel.querySelectorAll('img'), (image) => image.decode()))
  return panel
}

const ns = 'http://www.w3.org/2000/svg'
export async function landscape(scene: Scene, focus: Focus, signal: AbortSignal) {
  const bg = backgrounds.get(scene.sceneKey)
  const view = document.createElementNS(ns, 'svg')
  const b = shot(scene, focus)
  view.setAttribute('viewBox', [b.x, b.y, b.width, b.height].join(' '))
  view.setAttribute('aria-hidden', 'true')
  if (import.meta.env.PUBLIC_OBSERVER_SAMPLE === 'on' && scene.manifestVersion === 'sample-v1') {
    const local = (host: string) => host === 'localhost' || host === [127, 0, 0, 1].join('.')
    if (!local(location.hostname) || !local(new URL(site.api).hostname)) throw Error('scene')
    const { sampleScene } = await import('./sample-scene')
    signal.throwIfAborted()
    return sampleScene(view, scene)
  }
  if (
    scene.manifestVersion !== String(assets.version) ||
    !bg ||
    bg.width !== scene.width ||
    bg.height !== scene.height
  ) {
    throw Error('scene')
  }
  const pending: Promise<void>[] = []
  function layer(image: string, rect: Box, avatar = false) {
    const src = '/school-assets/' + image
    const img = new Image()
    img.src = src
    pending.push(
      img.decode().then(() => {
        if (!avatar && (img.naturalWidth !== scene.width || img.naturalHeight !== scene.height)) throw Error('size')
      }),
    )
    const node = document.createElementNS(ns, 'image')
    node.setAttribute('href', src)
    for (const [name, value] of Object.entries(rect)) node.setAttribute(name, String(value))
    if (avatar) node.style.clipPath = 'circle(50% at center) fill-box'
    view.append(node)
  }
  layer(bg.image, { x: 0, y: 0, width: scene.width, height: scene.height })
  for (const a of scene.actors) {
    const image = sprites.get(a.sprite)
    if (!image) throw Error('sprite')
    layer(image, { ...a.box, x: a.anchor.x + a.offset.x, y: a.anchor.y + a.offset.y }, true)
  }
  await Promise.all(pending)
  signal.throwIfAborted()
  return view
}
