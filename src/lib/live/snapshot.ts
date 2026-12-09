// A picture of the live map's view, drawn on a canvas from what the page shows:
// the scene, every avatar in its colours (and the ring of the student looked
// for), the gestures over them, the place labels, the "+N" and the room's title,
// each where it is on screen. Not drawn: what floats over the map (the panels, the
// search, the zoom and back buttons, an avatar's card). The whole picture is
// drawn, at its full size, whatever part of it is zoomed into or scrolled to.
// The scene and the avatars are this site's own pictures, so the canvas can be
// read. A line in the corner says where and when (share.ts).

/** The widest picture made, in pixels. */
const MOST_PX = 4096

interface Box {
  x: number
  y: number
  w: number
  h: number
}

/** How many canvas pixels to one CSS pixel of the stage: the scene's own resolution, between 1 and 3. */
export function shotScale(natural: number, width: number): number {
  if (!(natural > 0) || !(width > 0)) return 2
  return Math.max(1, Math.min(3, natural / width, MOST_PX / width))
}

/** The corner line's box: its font size and padding from the picture's width, at the bottom right. */
export function stampBox(width: number, height: number, textWidth: number): { size: number; pad: number; x: number; y: number; w: number; h: number } {
  const size = Math.max(11, Math.min(18, width * 0.014))
  const pad = size * 0.6
  const w = textWidth + pad * 2
  const h = size + pad * 1.4
  const edge = size * 0.75
  return { size, pad, x: width - w - edge, y: height - h - edge, w, h }
}

function shown(el: Element): boolean {
  if (el.closest('[hidden]')) return false
  const s = getComputedStyle(el)
  if (s.display === 'none' || s.visibility === 'hidden' || Number(s.opacity) === 0) return false
  const r = el.getBoundingClientRect()
  return r.width > 0 && r.height > 0
}

/**
 * The corner line's font: Latin faces first, so its · and digits come out as on the page's body text; a Chinese face
 * alone draws the · as a big round dot. The page's own faces follow for the Chinese.
 */
export function stampFont(page: string): string {
  return `"Segoe UI", "Helvetica Neue", Roboto, Arial, ${page || 'sans-serif'}`
}

function fontOf(s: CSSStyleDeclaration): string {
  return `${s.fontStyle} ${s.fontWeight} ${s.fontSize} ${s.fontFamily}`
}

function roundRect(ctx: CanvasRenderingContext2D, b: Box, r: number): void {
  const radius = Math.max(0, Math.min(r, b.w / 2, b.h / 2))
  ctx.beginPath()
  ctx.roundRect(b.x, b.y, b.w, b.h, radius)
}

const visibleColour = (c: string) => c !== '' && c !== 'transparent' && !/rgba?\([^)]*,\s*0\)$/.test(c) && !/\/\s*0\)$/.test(c)

class Drawer {
  constructor(
    private readonly ctx: CanvasRenderingContext2D,
    private readonly origin: DOMRect,
    /** The camera's zoom: on-screen pixels to one of the stage's own. */
    private readonly zoom: number,
  ) {}

  box(r: DOMRect | DOMRectReadOnly): Box {
    return { x: (r.left - this.origin.left) / this.zoom, y: (r.top - this.origin.top) / this.zoom, w: r.width / this.zoom, h: r.height / this.zoom }
  }

  /** A label, "+N" or title: its ground, its edge, and every bit of its words where they are. */
  frame(el: HTMLElement): void {
    const ctx = this.ctx
    const s = getComputedStyle(el)
    const b = this.box(el.getBoundingClientRect())
    const radius = Number.parseFloat(s.borderTopLeftRadius) || 0
    ctx.save()
    ctx.globalAlpha = Number(s.opacity) || 1
    roundRect(ctx, b, radius)
    if (visibleColour(s.backgroundColor)) {
      ctx.fillStyle = s.backgroundColor
      ctx.fill()
    }
    const edge = Number.parseFloat(s.borderTopWidth) || 0
    if (edge && visibleColour(s.borderTopColor)) {
      roundRect(ctx, { x: b.x + edge / 2, y: b.y + edge / 2, w: b.w - edge, h: b.h - edge }, radius - edge / 2)
      ctx.lineWidth = edge
      ctx.strokeStyle = s.borderTopColor
      ctx.stroke()
    }
    this.words(el)
    ctx.restore()
  }

  /** The words in `el`, each run of text in its own font and colour, where the page set it. */
  private words(el: HTMLElement): void {
    const ctx = this.ctx
    const doc = el.ownerDocument
    const walk = doc.createTreeWalker(el, NodeFilter.SHOW_TEXT)
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const text = n.textContent ?? ''
      const parent = n.parentElement
      if (!text.trim() || !parent || !shown(parent)) continue
      const range = doc.createRange()
      range.selectNodeContents(n)
      const rects = [...range.getClientRects()].filter((r) => r.width > 0)
      if (!rects.length) continue
      const s = getComputedStyle(parent)
      ctx.font = fontOf(s)
      ctx.fillStyle = s.color
      ctx.textBaseline = 'middle'
      ctx.textAlign = 'left'
      if ('letterSpacing' in ctx) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = s.letterSpacing === 'normal' ? '0px' : s.letterSpacing
      // One line each (the labels do not wrap); a run that wraps is drawn on its first line's box, cut to fit.
      const b = this.box(rects[0])
      ctx.fillText(text.trim(), b.x, b.y + b.h / 2, rects.length > 1 ? undefined : b.w + 2)
    }
  }

  /** An avatar: its ground, its picture in a circle, its edge, the ring of the one looked for, and a gesture over it. */
  avatar(fig: HTMLElement): void {
    const ctx = this.ctx
    const body = fig.querySelector<HTMLElement>('.body')
    if (!body) return
    const s = getComputedStyle(body)
    const b = this.box(body.getBoundingClientRect())
    const cx = b.x + b.w / 2
    const cy = b.y + b.h / 2
    const r = Math.min(b.w, b.h) / 2
    ctx.save()
    ctx.globalAlpha = Number(getComputedStyle(fig).opacity) || 1
    ctx.beginPath()
    ctx.arc(cx, cy, r, 0, Math.PI * 2)
    ctx.fillStyle = visibleColour(s.backgroundColor) ? s.backgroundColor : '#fff'
    ctx.fill()
    const img = body.querySelector('img')
    if (img && img.complete && img.naturalWidth) {
      ctx.save()
      ctx.clip()
      // As object-fit: cover does.
      const k = Math.max(b.w / img.naturalWidth, b.h / img.naturalHeight)
      const w = img.naturalWidth * k
      const h = img.naturalHeight * k
      ctx.drawImage(img, cx - w / 2, cy - h / 2, w, h)
      ctx.restore()
    }
    const edge = Number.parseFloat(s.borderTopWidth) || 0
    if (edge) {
      ctx.beginPath()
      ctx.arc(cx, cy, r - edge / 2, 0, Math.PI * 2)
      ctx.lineWidth = edge
      ctx.strokeStyle = s.borderTopColor
      ctx.stroke()
    }
    if (fig.hasAttribute('data-found') && s.outlineStyle !== 'none') {
      const width = Number.parseFloat(s.outlineWidth) || 3
      ctx.beginPath()
      ctx.arc(cx, cy, r + (Number.parseFloat(s.outlineOffset) || 2) + width / 2, 0, Math.PI * 2)
      ctx.lineWidth = width
      ctx.strokeStyle = s.outlineColor
      ctx.stroke()
    }
    ctx.restore()
    this.gesture(fig, cx, b.y)
  }

  // What is over an avatar for a moment (a "…", a hand, a bulb): its ::after, drawn just over its head.
  private gesture(fig: HTMLElement, cx: number, top: number): void {
    if (!fig.dataset.gesture) return
    const s = getComputedStyle(fig, '::after')
    const raw = s.content
    if (!raw || raw === 'none' || raw === 'normal') return
    const text = raw.replace(/^["']|["']$/g, '')
    const ctx = this.ctx
    const size = Number.parseFloat(s.fontSize) || 12
    ctx.save()
    ctx.font = fontOf(s)
    const w = text ? ctx.measureText(text).width + size * 0.6 : Number.parseFloat(s.width) || size
    const h = text ? size * 1.4 : Number.parseFloat(s.height) || size * 0.8
    const box = { x: cx - w / 2, y: top - 2 - h, w, h }
    if (visibleColour(s.backgroundColor)) {
      roundRect(ctx, box, Number.parseFloat(s.borderTopLeftRadius) || h / 2)
      ctx.fillStyle = s.backgroundColor
      ctx.shadowColor = 'rgb(0 0 0 / 0.25)'
      ctx.shadowBlur = 4
      ctx.fill()
      ctx.shadowColor = 'transparent'
    }
    if (text) {
      ctx.fillStyle = s.color
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(text, cx, box.y + h / 2)
    }
    ctx.restore()
  }
}

/**
 * Draws the stage (the scene with its labels and avatars, data-live-stage) as it is now, with `stamp` in the bottom
 * right corner, and gives it back as a PNG.
 */
export async function drawStage(stage: HTMLElement, stamp: string): Promise<Blob> {
  const scene = stage.querySelector<HTMLImageElement>('img.scene')
  if (!scene) throw new Error('no scene')
  await scene.decode().catch(() => undefined)
  if (!scene.naturalWidth) throw new Error('scene not loaded')
  const width = stage.offsetWidth
  const height = stage.offsetHeight
  const origin = stage.getBoundingClientRect()
  const zoom = origin.width / width || 1
  const k = shotScale(scene.naturalWidth, width)
  const canvas = stage.ownerDocument.createElement('canvas')
  canvas.width = Math.round(width * k)
  canvas.height = Math.round(height * k)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('no canvas')
  ctx.scale(k, k)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(scene, 0, 0, width, height)

  const d = new Drawer(ctx, origin, zoom)
  // In the page's order, so what is over what stays so: the labels, then the avatars and "+N", then the title.
  for (const el of stage.querySelectorAll<HTMLElement>('.place-label')) if (shown(el)) d.frame(el)
  for (const el of stage.querySelectorAll<HTMLElement>('.figure, .more')) {
    if (el.hasAttribute('data-leaving') || !shown(el)) continue
    if (el.classList.contains('more')) d.frame(el)
    else d.avatar(el)
  }
  for (const el of stage.querySelectorAll<HTMLElement>('.room-title')) if (shown(el)) d.frame(el)

  // The corner line, white on a dark ground, in the page's font.
  const font = stampFont(getComputedStyle(stage).fontFamily)
  const probe = stampBox(width, height, 0)
  ctx.font = `600 ${probe.size}px ${font}`
  const box = stampBox(width, height, ctx.measureText(stamp).width)
  ctx.fillStyle = 'rgb(31 20 16 / 0.72)'
  roundRect(ctx, box, box.h / 2)
  ctx.fill()
  ctx.fillStyle = '#fff'
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'left'
  ctx.fillText(stamp, box.x + box.pad, box.y + box.h / 2)

  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('no picture'))), 'image/png'))
}
