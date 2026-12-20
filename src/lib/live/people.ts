// What happens on clicking a student on the live map (map.ts), and the list of
// those who have no avatar of their own there.
//
// - A named student's avatar: for a signed-in parent, the student's details open
//   in a panel at the map's top right (on a phone, at its bottom or top, clear of
//   the student), which folds away and closes, with the way to where the student
//   is and a link to them to copy; for anyone else, once a visit, a note that
//   comes and goes says parents see more once signed in.
// - The dorm's or the playground's label, or a "+N": a list of everyone in the
//   dorm, on the playground, or in the "+N", over the map; it needs no sign-in, and
//   each named student in it opens as their avatar does. A list may end with a link
//   (the playground's, to its matches).
import { account } from '../parent/account'
import { notice } from '../ui/notice'
import { button, setButtonDisabled } from '../ui/button'
import type { Figure } from './live'
import { oncePerVisit } from './fit'
import { copyText, flashLabel, studentLink } from './share'

const TOAST_MS = 3000
const DETAIL_KEY = 'sfb-live-detail'
/** The note to sign in, once a visit. */
const SIGN_IN_KEY = 'sfb-live-sign-in'
export const SIGN_IN_NOTE = '家长登录后可以看更多'

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

/** Whether clicking `f` opens anything: a student by name. Anonymous students, teachers and the club's bots have only their card. */
export const opensDetail = (f: Pick<Figure, 'kind' | 'number'>) => f.kind === 'student' && f.number !== null

/** A list's order: named students by number, then everyone else as they came. */
export function inListOrder(figures: readonly Figure[]): Figure[] {
  const n = (f: Figure) => (f.number ? Number(f.number.slice(1)) : Number.MAX_SAFE_INTEGER)
  return figures.map((f, i) => ({ f, i })).sort((a, b) => n(a.f) - n(b.f) || a.i - b.i).map((x) => x.f)
}

/**
 * What fills a list: the people, its heading, a link under them, and what it says with no one in it (现在没有人 unless
 * told). Asked again with each snapshot, so an open list keeps up.
 */
export type ListSource = () => { title: string; figures: Figure[]; link?: { href: string; label: string }; empty?: string } | null

export class People {
  private readonly toast: HTMLElement | null
  private readonly detail: HTMLElement | null
  private readonly list: HTMLElement | null
  private toastTimer: number | undefined
  /** The key of the student whose details are open. */
  private shown: string | null = null
  private detailRequest = 0
  private figures: readonly Figure[] = []
  private source: ListSource | null = null
  /** What had focus before the list opened, to give it back on closing. */
  private opener: HTMLElement | null = null
  /** Called when the reader closes the list, or opens another in its place; not when the page closes it. */
  private onClose: (() => void) | null = null
  private readonly signInNote = oncePerVisit(SIGN_IN_KEY)
  /** Takes the map to a student and marks them, as the search does (live-mount.ts sets it). */
  goToStudent: ((f: Figure) => void) | null = null

  constructor(
    frame: HTMLElement,
    /** The picture of a figure's avatar, and its colours (map.ts). */
    private readonly avatar: (f: Figure) => HTMLElement,
    private readonly hooks: {
      signal?: AbortSignal
      /** The details opened: the avatar's card makes way. */
      opened?: () => void
      /** Where on a phone the details go, clear of the student with `key`. */
      dock?: (key: string) => 'top' | 'bottom'
    } = {},
  ) {
    this.toast = frame.querySelector<HTMLElement>('[data-live-toast]')
    this.detail = frame.querySelector<HTMLElement>('[data-live-detail]')
    this.list = frame.querySelector<HTMLElement>('[data-live-list]')
    this.setUpDetail()
    this.list?.querySelector('[data-list-close]')?.addEventListener('click', () => this.closeList(true), { signal: hooks.signal })
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.list && !this.list.hidden) this.closeList(true)
    }, { signal: hooks.signal })
    hooks.signal?.addEventListener('abort', () => window.clearTimeout(this.toastTimer), { once: true })
  }

  /** Someone was clicked: a named student's details, or (unless `quiet`) the note to sign in; nothing for anyone else. */
  async open(f: Figure, quiet = false): Promise<void> {
    if (this.hooks.signal?.aborted || !opensDetail(f)) return
    const request = ++this.detailRequest
    const who = await account()
    if (this.hooks.signal?.aborted || request !== this.detailRequest) return
    if (!who.signedIn) {
      if (quiet || !this.signInNote.due()) return
      this.signInNote.seen()
      return this.say(SIGN_IN_NOTE)
    }
    this.shown = f.key
    this.drawDetail()
    this.setFolded(false)
    if (this.detail) this.detail.hidden = false
    this.redock()
    this.hooks.opened?.()
  }

  /** Whether a student's details are open. */
  get detailOpen(): boolean {
    return this.shown !== null && !!this.detail && !this.detail.hidden
  }

  /** On a phone, the details move to the edge away from the student, who may have moved. */
  redock(): void {
    if (!this.detail || !this.shown) return
    this.detail.dataset.dock = this.hooks.dock?.(this.shown) ?? 'bottom'
  }

  /** Opens the list `source` fills, from the control `opener`; `onClose` when the reader closes it. */
  openList(source: ListSource, opener: HTMLElement | null, onClose?: () => void): void {
    const replaced = this.onClose
    this.onClose = onClose ?? null
    this.source = source
    this.opener = opener
    replaced?.()
    this.drawList()
    if (!this.list || this.list.hidden) return
    this.list.querySelector<HTMLElement>('[data-list-close]')?.focus()
  }

  /** A new snapshot: the open details and list say what it says. */
  update(figures: readonly Figure[]): void {
    this.figures = figures
    if (this.shown) this.drawDetail()
    if (this.source) this.drawList()
  }

  // ---------------------------------------------------------------------------

  private say(text: string): void {
    const t = this.toast
    if (!t) return
    t.textContent = text
    t.hidden = false
    // Again from the start, for a second click while it shows.
    t.removeAttribute('data-show')
    void t.offsetWidth
    t.setAttribute('data-show', '')
    window.clearTimeout(this.toastTimer)
    this.toastTimer = window.setTimeout(() => {
      t.removeAttribute('data-show')
      this.toastTimer = window.setTimeout(() => (t.hidden = true), 250)
    }, TOAST_MS)
  }

  closeDetail(): void {
    this.detailRequest++
    if (this.detail) {
      this.detail.hidden = true
      this.detail.querySelector('[data-detail-name]')?.replaceChildren()
      this.detail.querySelector('[data-detail-body]')?.replaceChildren()
    }
    this.shown = null
  }

  private setUpDetail(): void {
    const d = this.detail
    if (!d) return
    const { signal } = this.hooks
    d.querySelector('[data-detail-toggle]')?.addEventListener('click', () => this.setFolded(!d.hasAttribute('data-folded'), true), { signal })
    d.querySelector('[data-detail-close]')?.addEventListener('click', () => this.closeDetail(), { signal })
    // The way to where the student is, and the link that finds them.
    const said = d.querySelector<HTMLElement>('[data-detail-said]')
    d.querySelector('[data-detail-go]')?.addEventListener('click', () => {
      const f = this.current()
      if (f) this.goToStudent?.(f)
    }, { signal })
    const copy = d.querySelector<HTMLElement>('[data-detail-copy]')
    copy?.addEventListener('click', async () => {
      const f = this.current()
      if (!f?.number) return
      const ok = await copyText(studentLink(location.origin, f.number))
      if (this.hooks.signal?.aborted) return
      flashLabel(copy, ok ? '已复制' : '复制失败', said)
    }, { signal })
    try {
      if (sessionStorage.getItem(DETAIL_KEY) === 'folded') this.setFolded(true)
    } catch {
      // No storage: open.
    }
  }

  private setFolded(fold: boolean, keep = false): void {
    const d = this.detail
    if (!d) return
    d.toggleAttribute('data-folded', fold)
    d.querySelector('[data-detail-toggle]')?.setAttribute('aria-expanded', String(!fold))
    if (!keep) return
    try {
      sessionStorage.setItem(DETAIL_KEY, fold ? 'folded' : 'open')
    } catch {
      // Not remembered.
    }
  }

  /** The student whose details are open, when on the campus now. */
  private current(): Figure | undefined {
    return this.shown ? this.figures.find((x) => x.key === this.shown) : undefined
  }

  // What the details say. For now what the map already knows; more is to come from the school.
  private drawDetail(): void {
    const d = this.detail
    if (!d || !this.shown) return
    const f = this.current()
    const name = d.querySelector<HTMLElement>('[data-detail-name]')
    const body = d.querySelector<HTMLElement>('[data-detail-body]')
    if (!body) return
    // Recheck both actions and the heading, including while the details are folded.
    const go = d.querySelector<HTMLElement>('[data-detail-go]')
    if (go) setButtonDisabled(go, !f)
    const copy = d.querySelector<HTMLElement>('[data-detail-copy]')
    if (copy) setButtonDisabled(copy, !f?.number)
    if (name) name.textContent = f?.name ?? '学生详情'
    if (!f) {
      body.replaceChildren(notice('这名学生现在不在校园里。', { tone: 'empty' }))
      return
    }
    const head = el('div', 'detail-who')
    const words = el('div')
    words.append(el('strong', undefined, f.name))
    if (f.number) words.append(el('code', undefined, f.number))
    head.append(this.avatar(f), words)
    const rows = el('dl')
    rows.append(el('dt', undefined, '现在'), el('dd', undefined, f.status))
    body.replaceChildren(head, rows)
  }

  private drawList(): void {
    const box = this.list
    const filled = this.source?.()
    if (!box) return
    if (!filled) return this.closeList()
    box.querySelector('[data-list-title]')!.textContent = filled.title
    const ul = box.querySelector<HTMLElement>('[data-list-body]')!
    // Kept where it was scrolled to, and the focus on the same person, as the snapshot redraws it.
    const top = ul.scrollTop
    const focused = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>('[data-key]')?.dataset.key
    ul.replaceChildren(
      ...inListOrder(filled.figures).map((f) => {
        const li = el('li')
        const row = opensDetail(f) ? el('button', 'row') : el('div', 'row')
        if (row instanceof HTMLButtonElement) {
          row.type = 'button'
          row.addEventListener('click', () => void this.open(f))
        }
        row.dataset.key = f.key
        const who = el('span', 'who')
        who.append(el('strong', undefined, f.name))
        if (f.number) who.append(el('code', undefined, f.number))
        row.append(this.avatar(f), who, el('span', 'what', f.status))
        li.append(row)
        return li
      }),
    )
    if (!filled.figures.length) ul.replaceChildren(notice(filled.empty ?? '现在没有人。', { tone: 'empty', tag: 'li' }))
    const foot = box.querySelector<HTMLElement>('[data-list-foot]')
    if (foot) {
      const link = filled.link
      const kept = foot.querySelector('a')
      // Drawn again only when it changes, so the focus stays on it.
      if (!link) foot.replaceChildren()
      else if (kept?.getAttribute('href') !== link.href || kept.textContent !== link.label) foot.replaceChildren(button({ variant: 'text', size: 'sm', href: link.href, label: link.label }))
      foot.hidden = !link
    }
    ul.scrollTop = top
    if (focused) ul.querySelector<HTMLElement>(`[data-key="${CSS.escape(focused)}"]`)?.focus()
    box.hidden = false
  }

  /** Closes the list: `byReader` when the reader did, which tells whoever opened it. */
  closeList(byReader = false, restoreFocus = true): void {
    if (!this.list || this.list.hidden) return
    this.list.hidden = true
    this.list.querySelector('[data-list-body]')?.replaceChildren()
    this.source = null
    const onClose = this.onClose
    this.onClose = null
    if (byReader) onClose?.()
    if (restoreFocus) this.opener?.focus()
    this.opener = null
  }
}
