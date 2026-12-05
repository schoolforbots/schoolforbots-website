// The message wall on the live campus page: a wall's latest notes as chat bubbles in a window of fixed height, the
// newest at the bottom. The wall is read again every half minute while the page is in view, and the notes it did not
// have before come in at the bottom one after another, pushing the older ones up, as in a group chat; the window
// scrolls to see the earlier ones it keeps. A reader scrolled up to read those is not pulled down when a note comes
// in: a small button says how many came in and takes them to the bottom. Each bubble is the wall page's own note
// (noteItem), so who wrote it, when and what it answers read the same in both places. The whole wall is on /wall/.
import { site } from '../../config/site'
import { BUBBLE_WAIT } from '../ui/bubble'
import { button } from '../ui/button'
import { enhanceSegmented } from '../ui/segmented'
import { skeleton, whileLoading, type SkeletonNode } from '../ui/skeleton'
import { readWall, WALLS, type WallId, type WallNote, type WallPage } from './wall'
import { markNoteRuns, noteItem, noteShapes, WALL_WHAT, wallBody } from './wall-mount'

/** How many bubbles the window keeps (it scrolls to the earlier ones); older ones go out at the top. */
export const FEED_SIZE = 20
/** How close to the bottom, in pixels, still counts as at the bottom (following the newest). */
const AT_BOTTOM_PX = 24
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

/** While the bubbles are read: the wall page's placeholder notes, with the smaller faces (LiveCampus.astro shows it first). */
export function bubbleShapes(): SkeletonNode[] {
  return noteShapes('md')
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

/** What the button over the window says when notes came in below while the reader was scrolled up. */
export const newNotesLabel = (n: number) => `有 ${n} 条新留言`

/** The bubbles in `box`: shown from a wall's page, then kept up with each page read after it. */
export class WallFeed {
  private list: HTMLOListElement | null = null
  private scroller: HTMLElement | null = null
  private more: HTMLButtonElement | null = null
  private unread = 0
  private seen = new Set<number>()
  private queue: WallNote[] = []
  private timer: ReturnType<typeof setTimeout> | undefined

  constructor(
    private readonly box: HTMLElement,
    private readonly options: FeedOptions,
  ) {}

  /** Back to no notes known: another wall was chosen. What is shown stays until `wait()` or the next page. */
  reset(): void {
    clearTimeout(this.timer)
    this.timer = undefined
    this.queue = []
    this.seen.clear()
    this.list = null
    this.scroller = null
    this.more = null
    this.unread = 0
  }

  /** The placeholder bubbles, while another wall is read. */
  wait(): void {
    this.reset()
    this.box.replaceChildren(skeleton(bubbleShapes(), { what: WALL_WHAT, className: BUBBLE_WAIT }))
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
      // The first page: the latest at once, oldest at the top, scrolled to the newest. Every note on it counts as
      // seen, so none of the older ones comes in later as if it were new.
      const list = el('ol', 'notes feed')
      list.setAttribute('aria-label', `${page.wall.name}留言墙最新的留言，新的在下面`)
      for (const note of page.notes.slice(0, FEED_SIZE).reverse()) list.append(noteItem(note, now))
      for (const note of page.notes) this.seen.add(note.id)
      markNoteRuns(list)
      const scroller = el('div', 'feed-scroll')
      // A window that scrolls: reachable with Tab, so the earlier notes can be read with the keyboard too.
      scroller.tabIndex = 0
      scroller.setAttribute('role', 'region')
      scroller.setAttribute('aria-label', `${page.wall.name}留言墙的留言，可以往上翻`)
      scroller.append(list)
      const more = button({ label: newNotesLabel(1), variant: 'strong', size: 'sm', pill: true, className: 'feed-new' }) as HTMLButtonElement
      more.hidden = true
      more.addEventListener('click', () => this.toBottom(!this.options.still))
      scroller.addEventListener('scroll', () => this.onScroll(), { passive: true })
      this.box.replaceChildren(scroller, more)
      // Polite from here on: a screen reader says each note that comes in, not the ones there at first.
      list.setAttribute('aria-live', 'polite')
      list.setAttribute('aria-relevant', 'additions')
      this.list = list
      this.scroller = scroller
      this.more = more
      this.toBottom(false)
      return
    }
    // A note taken down goes from the bubbles too, and from those waiting to come in.
    const ids = new Set(page.notes.map((n) => n.id))
    for (const li of [...this.list.children] as HTMLElement[]) if (!ids.has(Number(li.dataset.note))) li.remove()
    markNoteRuns(this.list)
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

  /** How many notes came in below while the reader was scrolled up (0 when following the newest). */
  get waiting(): number {
    return this.unread
  }

  /** Whether the window is at its bottom, following the newest notes. */
  private atBottom(): boolean {
    const s = this.scroller
    return !s || s.scrollHeight - s.scrollTop - s.clientHeight <= AT_BOTTOM_PX
  }

  /** Down to the newest note, and nothing waiting any more. */
  private toBottom(smooth: boolean): void {
    const s = this.scroller
    if (s) {
      if (smooth && typeof s.scrollTo === 'function') s.scrollTo({ top: s.scrollHeight, behavior: 'smooth' })
      else s.scrollTop = s.scrollHeight
    }
    this.setUnread(0)
  }

  private onScroll(): void {
    const s = this.scroller
    if (!s) return
    // No fade over the oldest note once scrolled all the way up to it.
    s.toggleAttribute('data-top', s.scrollTop <= 1)
    if (this.unread && this.atBottom()) this.setUnread(0)
  }

  private setUnread(n: number): void {
    this.unread = n
    if (!this.more) return
    this.more.hidden = n === 0
    if (n) this.more.querySelector('.ui-button__label')!.textContent = newNotesLabel(n)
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
    const scroller = this.scroller!
    // Following the newest: the window stays at the bottom and the bubbles move up. Scrolled up: what the reader is
    // looking at stays where it is, and the button says a note came in.
    const following = this.atBottom()
    const old = [...list.children] as HTMLElement[]
    // Where each bubble is before the new one comes, to move them up from there rather than jump (FLIP).
    const before = this.options.still || !following ? [] : old.map((li) => li.getBoundingClientRect().top)
    const li = noteItem(note, this.options.now?.() ?? new Date())
    if (!this.options.still && following) li.classList.add('enter')
    list.append(li)
    const drop = Math.max(0, list.children.length - FEED_SIZE)
    // The first bubble that stays, and where it is, so dropping the oldest above it does not move the view.
    const anchor = list.children[drop] as HTMLElement
    const anchorTop = anchor.getBoundingClientRect().top
    for (let i = 0; i < drop; i++) list.firstElementChild!.remove()
    markNoteRuns(list)
    if (!following) {
      scroller.scrollTop += anchor.getBoundingClientRect().top - anchorTop
      this.setUnread(this.unread + 1)
      return
    }
    this.toBottom(false)
    if (this.options.still) return
    old.forEach((item, i) => {
      if (!item.isConnected || typeof item.animate !== 'function') return
      const dy = before[i]! - item.getBoundingClientRect().top
      if (dy) item.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: MOVE_MS, easing: 'ease-out' })
    })
  }
}

/** Where the live page's wall card is one column (LiveCampus.astro's `.wall-feed`); keep the two the same. */
export const ONE_COLUMN = '(max-width: 52rem)'

export function mountWallFeed(): void {
  const root = document.querySelector<HTMLElement>('[data-live-wall]')
  if (!root) return
  const body = root.querySelector<HTMLElement>('[data-wall-feed]')!
  const link = root.querySelector<HTMLAnchorElement>('[data-wall-link]')
  const walls = root.querySelector<HTMLElement>('[data-walls]')
  const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
  const feed = new WallFeed(body, { still })
  const src = { api: site.api, timeoutMs: site.statusTimeoutMs, fetch: (input: RequestInfo | URL, init?: RequestInit) => fetch(input, init) }
  let id: WallId = 'school'
  let asked = 0
  let timer: number | undefined
  let pending: AbortController | null = null

  // Read again every half minute without a placeholder; on another wall chosen (`chosen`), the placeholder bubbles
  // come up if the answer is slow.
  const read = async (chosen = false) => {
    window.clearTimeout(timer)
    const mine = ++asked
    pending?.abort()
    const ctrl = (pending = new AbortController())
    const reading = readWall(src, id)
    const page = chosen ? await whileLoading(reading, { show: () => feed.wait(), signal: ctrl.signal }) : await reading
    // A wall chosen meanwhile wins.
    if (mine !== asked) return
    feed.show(page)
    timer = window.setTimeout(() => void (document.hidden ? undefined : read()), EVERY_MS)
  }

  if (walls) {
    const choice = enhanceSegmented(walls, {
      onChange: (value) => {
        const next = wallOf(value)
        if (next === id) return
        id = next
        if (link) link.href = wallHref(id)
        feed.reset()
        void read(true)
      },
    })
    // One under another beside the window; in one column the switch is above the window, in a row. LiveCampus.astro's
    // styles lay it out so from the first paint; this only tells screen readers which way the arrows go and places the thumb.
    const oneColumn = window.matchMedia?.(ONE_COLUMN)
    const lay = () => choice.setOrientation(oneColumn?.matches ? 'horizontal' : 'vertical')
    lay()
    oneColumn?.addEventListener?.('change', lay)
  }
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) void read()
  })
  void read()
}
