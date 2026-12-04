// The message wall on the live campus page: a wall's latest notes as chat bubbles, the newest at the bottom. The wall
// is read again every half minute while the page is in view, and the notes it did not have before come in at the
// bottom one after another, pushing the older ones up and out, as in a group chat. Each bubble is the wall page's own
// note (noteItem), so who wrote it, when and what it answers read the same in both places. The whole wall is on /wall/.
import { site } from '../../config/site'
import { readWall, WALLS, type WallId, type WallNote, type WallPage } from './wall'
import { noteItem, wallBody } from './wall-mount'

/** How many bubbles stay; older ones go out at the top. */
export const FEED_SIZE = 8
const EVERY_MS = 30_000
/** The pause between two new notes coming in, so several at once still come one by one. */
const GAP_MS = 1200
/** How long the bubbles take to move up for a new one. */
const MOVE_MS = 260

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

const wallOf = (s: string | null | undefined): WallId => WALLS.find((w) => w.id === s)?.id ?? 'school'

/** Where the whole of a wall is: /wall/, with the wall in the address when it is not the whole school's. */
export function wallHref(id: WallId): string {
  return id === 'school' ? '/wall/' : `/wall/?wall=${id}`
}

/** The notes of a page (newest first, as the school sends them) not seen before, oldest first: the order they come in. */
export function unseenNotes(notes: readonly WallNote[], seen: ReadonlySet<number>): WallNote[] {
  return notes.filter((n) => !seen.has(n.id)).reverse()
}

export interface FeedOptions {
  /** No movement: new notes just appear (prefers-reduced-motion). */
  still: boolean
  gapMs?: number
  now?: () => Date
}

/** The bubbles in `box`: shown from a wall's page, then kept up with each page read after it. */
export class WallFeed {
  private list: HTMLOListElement | null = null
  private seen = new Set<number>()
  private queue: WallNote[] = []
  private timer: ReturnType<typeof setTimeout> | undefined

  constructor(
    private readonly box: HTMLElement,
    private readonly options: FeedOptions,
  ) {}

  /** Back to nothing shown, saying it is reading: another wall was chosen. */
  reset(): void {
    clearTimeout(this.timer)
    this.timer = undefined
    this.queue = []
    this.seen.clear()
    this.list = null
    this.box.replaceChildren(el('p', 'quiet', '正在读…'))
  }

  show(page: WallPage | 'closed' | 'unreachable'): void {
    const now = this.options.now?.() ?? new Date()
    // A read that fails between two that did not leaves the bubbles there: the notes have not gone anywhere.
    if (page === 'unreachable' && this.list) return
    if (typeof page === 'string' || !page.notes.length) {
      this.reset()
      this.box.replaceChildren(wallBody(page, now))
      return
    }
    if (!this.list) {
      // The first page: the latest at once, oldest at the top. Every note on it counts as seen, so none of the older
      // ones comes in later as if it were new.
      const list = el('ol', 'notes feed')
      list.setAttribute('aria-label', `${page.wall.name}留言墙最新的留言，新的在下面`)
      for (const note of page.notes.slice(0, FEED_SIZE).reverse()) list.append(noteItem(note, now))
      for (const note of page.notes) this.seen.add(note.id)
      this.box.replaceChildren(list)
      // Polite from here on: a screen reader says each note that comes in, not the ones there at first.
      list.setAttribute('aria-live', 'polite')
      list.setAttribute('aria-relevant', 'additions')
      this.list = list
      return
    }
    // A note taken down goes from the bubbles too, and from those waiting to come in.
    const ids = new Set(page.notes.map((n) => n.id))
    for (const li of [...this.list.children] as HTMLElement[]) if (!ids.has(Number(li.dataset.note))) li.remove()
    this.queue = this.queue.filter((n) => ids.has(n.id))
    const fresh = unseenNotes(page.notes, this.seen)
    for (const note of fresh) this.seen.add(note.id)
    // After a long while away only the last few are worth bringing in one by one.
    this.queue = [...this.queue, ...fresh].slice(-FEED_SIZE)
    if (this.timer === undefined) this.next()
  }

  /** The bubbles' notes, oldest first. */
  get shown(): number[] {
    return this.list ? ([...this.list.children] as HTMLElement[]).map((li) => Number(li.dataset.note)) : []
  }

  /** Brings in the next note waiting, and the one after it a moment later. */
  private next(): void {
    this.timer = undefined
    const note = this.queue.shift()
    if (!note || !this.list) return
    this.add(note)
    if (this.queue.length) this.timer = setTimeout(() => this.next(), this.options.still ? 0 : (this.options.gapMs ?? GAP_MS))
  }

  private add(note: WallNote): void {
    const list = this.list!
    const old = [...list.children] as HTMLElement[]
    // Where each bubble is before the new one comes, to move them up from there rather than jump (FLIP).
    const before = this.options.still ? [] : old.map((li) => li.getBoundingClientRect().top)
    const li = noteItem(note, this.options.now?.() ?? new Date())
    if (!this.options.still) li.classList.add('enter')
    list.append(li)
    while (list.children.length > FEED_SIZE) list.firstElementChild!.remove()
    if (this.options.still) return
    old.forEach((item, i) => {
      if (!item.isConnected || typeof item.animate !== 'function') return
      const dy = before[i]! - item.getBoundingClientRect().top
      if (dy) item.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: MOVE_MS, easing: 'ease-out' })
    })
  }
}

export function mountWallFeed(): void {
  const root = document.querySelector<HTMLElement>('[data-live-wall]')
  if (!root) return
  const body = root.querySelector<HTMLElement>('[data-wall-feed]')!
  const link = root.querySelector<HTMLAnchorElement>('[data-wall-link]')
  const buttons = [...root.querySelectorAll<HTMLButtonElement>('[data-wall]')]
  const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
  const feed = new WallFeed(body, { still })
  const src = { api: site.api, timeoutMs: site.statusTimeoutMs, fetch: (input: RequestInfo | URL, init?: RequestInit) => fetch(input, init) }
  let id: WallId = 'school'
  let asked = 0
  let timer: number | undefined

  const read = async () => {
    window.clearTimeout(timer)
    const mine = ++asked
    const page = await readWall(src, id)
    // A wall chosen meanwhile wins.
    if (mine !== asked) return
    feed.show(page)
    body.removeAttribute('aria-busy')
    timer = window.setTimeout(() => void (document.hidden ? undefined : read()), EVERY_MS)
  }

  for (const b of buttons) {
    b.addEventListener('click', () => {
      const next = wallOf(b.dataset.wall)
      if (next === id) return
      id = next
      for (const x of buttons) x.setAttribute('aria-pressed', String(x === b))
      if (link) link.href = wallHref(id)
      feed.reset()
      body.setAttribute('aria-busy', 'true')
      void read()
    })
  }
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) void read()
  })
  void read()
}
