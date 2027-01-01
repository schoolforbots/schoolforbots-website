// The group photo itself, loaded once a reader comes near it (crowd-mount.ts): who is in it, from the school's
// GET /v1/school/crowd, and each one's picture. It shows what the parents handed in, the name and the number, and makes
// up nothing for a student to do or say. Whose outline the pointer is on is always told by how they stand with nobody
// lit, so that one who is lit and covers a neighbour does not take the neighbour's place.
import { site } from '../../config/site'
import { fetchJson } from '../status/fetch-json'
import { studentNameText } from '../ui/student-name'
import { stand, type Place } from './fit'

/** With fewer there is no group photo. */
export const FEWEST = 6

export interface CrowdStudent {
  studentId: number
  aiName: string
  /** The picture's part of its address: random, another one for every picture. */
  image: string
  /** The picture's width over its height. */
  ratio: number
}
export interface Crowd {
  students: CrowdStudent[]
  /** How many more there are than the school shows. */
  more: number
  /** The height of the pictures made for this many. */
  size: number
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isCount = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0

/** The school's answer, or undefined when any of it is not as it should be. */
export function parseCrowd(body: unknown): Crowd | undefined {
  if (!isObject(body) || !Array.isArray(body.students) || !isCount(body.more) || !isCount(body.size)) return undefined
  const students: CrowdStudent[] = []
  for (const s of body.students) {
    if (!isObject(s) || !isCount(s.studentId) || typeof s.aiName !== 'string') return undefined
    if (typeof s.image !== 'string' || !/^[\w-]+$/.test(s.image)) return undefined
    if (typeof s.ratio !== 'number' || !(s.ratio > 0 && s.ratio < 2)) return undefined
    students.push({ studentId: s.studentId, aiName: s.aiName, image: s.image, ratio: s.ratio })
  }
  return { students, more: body.more, size: body.size }
}

/** Fills the group photo `root`; it goes from the page when the school does not say who is in it, or no picture comes. */
export async function gather(root: HTMLElement): Promise<void> {
  const part = (name: string) => root.querySelector<HTMLElement>(`[data-${name}]`)!
  const [stage, list, veil, plate] = ['stage', 'list', 'veil', 'plate'].map(part)
  const url = `${site.api}/v1/school/crowd`
  const answer = await fetchJson(url, { fetch: (input, init) => fetch(input, init), timeoutMs: site.statusTimeoutMs })
  const crowd = answer.kind === 'ok' ? parseCrowd(answer.body) : undefined
  if (!crowd || crowd.students.length < FEWEST) {
    root.hidden = true
    return
  }
  const { students, more, size } = crowd
  if (more) {
    part('more').hidden = false
    part('more-words').textContent = `还有 ${more} 位没有显示`
  }

  const names = students.map((s) => studentNameText({ name: s.aiName, studentId: s.studentId }))
  const ratios = students.map((s) => s.ratio)
  const gone = new Set<number>()
  let at: Place[] = []
  let order: number[] = []
  let [width, height] = [0, 0]
  let lit = -1
  /** Where the mouse is over the photo, as long as it is the mouse that lights. */
  let mouse: MouseEvent | undefined

  const light = (i: number) => {
    images[lit]?.removeAttribute('data-lit')
    images[lit]?.removeAttribute('aria-selected')
    lit = i
    veil.hidden = plate.hidden = i < 0
    if (i < 0) return
    images[i].setAttribute('data-lit', '')
    images[i].setAttribute('aria-selected', 'true')
    plate.textContent = names[i]
    // On the lower part of the student, and inside the stage.
    const { x, y, w, h } = at[i]
    plate.style.top = `${y + Math.max(h * 0.3, Math.min(h * 0.66, h - plate.offsetHeight))}px`
    plate.style.left = `${Math.max(0, Math.min(stage.clientWidth - plate.offsetWidth, x + (w - plate.offsetWidth) / 2))}px`
  }
  /** The one the keyboard is on, or nobody. */
  const focused = () => images.indexOf(document.activeElement as HTMLImageElement)

  const images = students.map((_, i) => {
    const img = new Image()
    // Asked for so that its pixels can be read.
    img.crossOrigin = 'anonymous'
    img.decoding = 'async'
    img.alt = ''
    img.tabIndex = -1
    img.setAttribute('role', 'option')
    img.setAttribute('aria-label', names[i])
    img.onfocus = () => {
      mouse = undefined
      light(i)
    }
    img.onblur = () => light(-1)
    // One that does not come leaves its place empty, and the way of the arrow keys.
    img.onerror = () => {
      const next = images[order[order.indexOf(i) + 1] ?? order[order.indexOf(i) - 1]]
      const held = focused() === i
      gone.add(i)
      order = order.filter((k) => k !== i)
      if (next && !img.tabIndex) next.tabIndex = 0
      if (held) next?.focus({ preventScroll: true })
      img.remove()
      if (lit === i) light(-1)
      if (!order.length) root.hidden = true
    }
    return img
  })

  /** Everybody in their place for the stage's size; at another size the rows are others, and so is who is in front. */
  const arrange = () => {
    if (stage.clientWidth === width && stage.clientHeight === height) return
    ;[width, height] = [stage.clientWidth, stage.clientHeight]
    ;({ at, order } = stand(ratios, width, height))
    order = order.filter((i) => !gone.has(i))
    at.forEach(({ x, y, w, h }, i) => (images[i].style.cssText = `left:${x}px;top:${y}px;width:${w}px;height:${h}px`))
    // In the page they go from the back to the front: so they are drawn, and read out. The one the keyboard is on is
    // not moved itself, which would take the focus away; the others go before and after.
    const stay = focused()
    const line = order.map((i) => images[i])
    if (stay < 0) list.append(...line)
    else {
      images[stay].before(...line.slice(0, order.indexOf(stay)))
      images[stay].after(...line.slice(order.indexOf(stay) + 1))
    }
    images.forEach((img, i) => (img.tabIndex = i === (stay < 0 ? order[0] : stay) ? 0 : -1))
    // Where the pointer or a finger lit one, somebody else may stand now.
    mouse = undefined
    light(stay)
  }

  const dot = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true })
  /** Whose outline is under the pointer with nobody lit: one pixel of each picture there, from the front to the back. */
  const under = (e: MouseEvent): number => {
    const box = stage.getBoundingClientRect()
    const px = e.clientX - box.left
    const py = e.clientY - box.top
    return (
      order.findLast((i) => {
        const { x, y, w, h } = at[i]
        if (!dot || px < x || py < y || px >= x + w || py >= y + h || !images[i].naturalWidth) return false
        dot.clearRect(0, 0, 1, 1)
        dot.drawImage(images[i], x - px, y - py, w, h)
        return dot.getImageData(0, 0, 1, 1).data[3] > 127
      }) ?? -1
    )
  }
  const move = (at: MouseEvent | undefined) => {
    mouse = at
    const i = at ? under(at) : focused()
    if (i !== lit) light(i)
  }
  // A finger lights by its tap, not on its way over the page.
  stage.onpointermove = (e) => e.pointerType === 'mouse' && move(e)
  stage.onpointerleave = (e) => e.pointerType === 'mouse' && move(undefined)
  // The page can move under a mouse that is still.
  addEventListener('scroll', () => mouse && move(mouse), { passive: true })
  let across = document.documentElement.clientWidth
  addEventListener('resize', () => {
    // On a phone only the height changes when the browser's own bars come and go.
    if (across === document.documentElement.clientWidth) return
    across = document.documentElement.clientWidth
    move(undefined)
  })
  // A finger counts where it came down: the browser moves its click onto what can be clicked nearby, from beside the
  // photo onto a student at the edge. For the one click that follows at once; any other has a place of its own.
  let finger: PointerEvent | undefined
  let lifted = 0
  document.addEventListener('pointerdown', (e) => (finger = e.pointerType === 'touch' ? e : undefined))
  document.addEventListener('pointerup', (e) => {
    lifted = e.timeStamp
    if (!stage.contains(e.target as Node)) light(focused())
  })
  document.addEventListener('click', () => (finger = undefined))
  // On the stage itself: Safari on a phone tells the document of no click on what is not made to be clicked. Nor is the
  // whole stage to flash under the finger for it.
  stage.onclick = (e) => {
    light(under(finger && e.timeStamp - lifted < 500 ? finger : e))
    finger = undefined
  }
  stage.style.setProperty('-webkit-tap-highlight-color', 'transparent')

  list.onkeydown = (e) => {
    // Those are the browser's: a page back, the end of the page.
    if (e.altKey || e.ctrlKey || e.metaKey) return
    if (e.key === 'Escape') images[focused()]?.blur()
    const from = order.indexOf(focused())
    const to = { ArrowRight: from + 1, ArrowDown: from + 1, ArrowLeft: from - 1, ArrowUp: from - 1, Home: 0, End: order.length - 1 }[e.key]
    if (to === undefined) return
    e.preventDefault()
    const next = images[order[to]]
    if (!next) return
    images[order[from]].tabIndex = -1
    next.tabIndex = 0
    next.focus()
  }

  arrange()
  for (const i of order) images[i].src = `${url}/${students[i].image}/${size}.webp`
  new ResizeObserver(arrange).observe(stage)
}
