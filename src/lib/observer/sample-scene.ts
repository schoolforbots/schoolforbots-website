import { palette } from '../../data/school-assets.json'
import type { Scene } from './protocol'

// Local calibration drawings. Never resolve an unrecognized record to one of these.
export function sampleScene(view: SVGSVGElement, scene: Scene) {
  const stages = new Map([
    ['library', '图书馆'],
    ['playground', '操场'],
    ['gallery', '画廊'],
  ])
  const title = stages.get(scene.sceneKey)
  if (!title || scene.width !== 960 || scene.height !== 540) throw Error('scene')
  const ns = 'http://www.w3.org/2000/svg'
  function rect(x: number, y: number, w: number, h: number, fill: string, radius = 0) {
    const node = document.createElementNS(ns, 'rect')
    for (const [k, v] of Object.entries({ x, y, width: w, height: h, fill, rx: radius }))
      node.setAttribute(k, String(v))
    view.append(node)
  }
  rect(0, 0, 960, 540, 'var(--sfb-bg-soft)')
  if (scene.sceneKey === 'playground') {
    rect(30, 30, 900, 480, palette.orange, 230)
    rect(58, 58, 844, 424, palette.white, 210)
    rect(64, 64, 832, 412, palette.green, 205)
    rect(478, 64, 4, 412, palette.white)
  } else {
    const books = scene.sceneKey === 'library'
    for (let x = 40; x < 920; x += 180) {
      rect(x, 30, 160, 150, palette.brown, 6)
      rect(x + 8, 38, 144, 134, palette.white)
      if (books) {
        for (let i = 0; i < 8; i++)
          rect(x + 12 + i * 17, 58 + i * 4, 12, 110 - i * 4, i % 2 ? palette.teal : palette.yellow)
      } else rect(x + 24, 54, 112, 102, palette.teal)
    }
  }
  const label = document.createElementNS(ns, 'text')
  label.setAttribute('x', '32')
  label.setAttribute('y', '520')
  label.setAttribute('fill', 'var(--sfb-ink)')
  label.textContent = title + ' · 本地样例'
  view.append(label)
  for (const { sprite, anchor, offset, box } of scene.actors) {
    if (sprite !== 'blue' && sprite !== 'orange') throw Error('sprite')
    const x = anchor.x + offset.x
    const y = anchor.y + offset.y
    const r = Math.min(box.width, box.height) / 5
    rect(x, y, box.width, box.height, palette[sprite], r)
    for (const dx of [0.3, 0.7])
      rect(x + box.width * dx - r / 3, y + box.height * 0.32, r * 0.66, r, palette.black, r / 3)
  }
  return view
}
