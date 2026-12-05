/*
 * A switch between a few options, one of them chosen (`ui-segmented`): a tray, a thumb under the chosen option that
 * slides to the next one chosen, and the options as buttons. Styles: components/ui/segmented.css. The same HTML comes
 * from components/ui/Segmented.astro (for pages made when the site is built) and from `segmented()` below (for parts
 * made in the browser); `enhanceSegmented()` gives either one its behaviour.
 *
 * For screen readers it is a radio group (`role="radio"`, `aria-checked`): one choice of several, of which exactly one
 * holds, and the arrow keys both move to and choose the next, as with radio buttons. A switch that shows one of several
 * panels can be a tab list instead (`role: 'tab'`: `role="tab"`, `aria-selected`, `aria-controls`), so the panel stays
 * tied to its tab. Either way the chosen option is the one stop for Tab (a roving tabindex).
 */

export type SegmentedRole = 'radio' | 'tab'
export type SegmentedSize = 'sm' | 'md'
export type SegmentedOrientation = 'horizontal' | 'vertical'

export interface SegmentedOption {
  value: string
  /** The words on the option; in the browser also a node (two lines, say). */
  label: string | Node
  /**
   * Shorter words, shown instead of `label` when the switch does not fit its place with the full ones ("DSH" for
   * "DSH（DeepSeek Harness）"). Screen readers still read the full words.
   */
  short?: string
  /** The option's name for screen readers, when the words shown are not enough. */
  ariaLabel?: string
  /** An icon before the words (in the browser; the .astro component takes a component). */
  icon?: Node
  disabled?: boolean
  /** Why it cannot be chosen, shown on hover. */
  disabledReason?: string
  /** The id of the panel the option shows (with `role: 'tab'`). */
  controls?: string
  id?: string
}

export interface SegmentedProps {
  /** What is being chosen, for screen readers ("选一个月"). */
  label: string
  options: SegmentedOption[]
  /** The value chosen; none when left out or not among the options. */
  value?: string | null
  size?: SegmentedSize
  role?: SegmentedRole
  /** As wide as its container, the options sharing the width equally. */
  fill?: boolean
  /**
   * Little room at the sides of each option, and with `fill` the options keep sharing the width equally even when
   * that is narrower than their words would like: for a row of short items in a narrow space (seven days on a phone).
   */
  tight?: boolean
  /**
   * The options side by side (the default), or one under another with the thumb sliding up and down: for a short list
   * beside what it switches (the walls beside the message wall). `aria-orientation` says which; with `vertical` the up
   * and down arrows move a tab list too.
   */
  orientation?: SegmentedOrientation
}

export interface SegmentedChangeDetail {
  value: string
  previous: string | null
}

export interface SelectOptions {
  /** No `change` event and no `onChange` call: for a choice made by the page itself (from the address, say). */
  silent?: boolean
  /** Move the keyboard focus to the option too. */
  focus?: boolean
  /** Slide the thumb; when false it jumps. Default true. */
  animate?: boolean
}

export interface SegmentedController {
  readonly root: HTMLElement
  /** The value chosen, or null. */
  readonly value: string | null
  /** Chooses the option with this value; false when there is none, or it is disabled, or it is already chosen. */
  select(value: string, options?: SelectOptions): boolean
  /** New options (the months of another year, say); `value` is chosen among them, silently. */
  setOptions(options: SegmentedOption[], value?: string | null): void
  /** Measures again and puts the thumb under the chosen option (after the switch was hidden, say). */
  refresh(): void
  /** Lays the options out the other way (side by side where there is no room for a column, say); the thumb jumps. */
  setOrientation(orientation: SegmentedOrientation): void
  /** Stops listening; the HTML stays. */
  destroy(): void
}

export interface EnhanceOptions {
  onChange?: (value: string, detail: SegmentedChangeDetail) => void
}

const ROOT = 'ui-segmented'
const TRACK = 'ui-segmented__track'
const THUMB = 'ui-segmented__thumb'
const OPTION = 'ui-segmented__option'
const LABEL = 'ui-segmented__label'
const LONG = 'ui-segmented__long'
const SHORT = 'ui-segmented__short'

type Attrs = Record<string, string>

/** The attributes of the switch itself; Segmented.astro spreads the same. */
export function segmentedRootAttrs(p: Pick<SegmentedProps, 'label' | 'size' | 'role' | 'fill' | 'tight' | 'orientation'>): Attrs {
  const a: Attrs = {
    class: ROOT,
    role: (p.role ?? 'radio') === 'tab' ? 'tablist' : 'radiogroup',
    'aria-label': p.label,
    'data-size': p.size ?? 'md',
  }
  if (p.fill) a['data-fill'] = ''
  if (p.tight) a['data-tight'] = ''
  // Side by side is the default and goes unsaid, so the switches that are not vertical keep their HTML.
  if (p.orientation === 'vertical') {
    a['aria-orientation'] = 'vertical'
    a['data-orientation'] = 'vertical'
  }
  return a
}

/** The index of the option that takes the Tab stop: the chosen one, or else the first that can be chosen. */
export function focusableIndex(options: Pick<SegmentedOption, 'value' | 'disabled'>[], value: string | null | undefined): number {
  const chosen = options.findIndex((o) => o.value === value && !o.disabled)
  return chosen >= 0 ? chosen : options.findIndex((o) => !o.disabled)
}

/** The attributes of one option; Segmented.astro spreads the same. */
export function segmentedOptionAttrs(o: Omit<SegmentedOption, 'label' | 'icon' | 'short'>, chosen: boolean, tabStop: boolean, role: SegmentedRole = 'radio'): Attrs {
  const a: Attrs = { type: 'button', class: OPTION, role, 'data-value': o.value, tabindex: tabStop ? '0' : '-1' }
  a[role === 'tab' ? 'aria-selected' : 'aria-checked'] = String(chosen)
  if (o.id) a.id = o.id
  if (o.controls) a['aria-controls'] = o.controls
  if (o.ariaLabel) a['aria-label'] = o.ariaLabel
  if (o.disabled) {
    a['aria-disabled'] = 'true'
    if (o.disabledReason) a.title = o.disabledReason
  }
  return a
}

function setAttrs(el: Element, attrs: Attrs): void {
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
}

function optionElement(doc: Document, o: SegmentedOption, chosen: boolean, tabStop: boolean, role: SegmentedRole): HTMLButtonElement {
  const b = doc.createElement('button')
  setAttrs(b, segmentedOptionAttrs(o, chosen, tabStop, role))
  if (o.icon) b.append(o.icon)
  const label = doc.createElement('span')
  label.className = LABEL
  if (o.short) {
    // Both, the full words for screen readers and the short ones hidden from them; segmented.css shows one.
    const long = doc.createElement('span')
    long.className = LONG
    long.append(o.label)
    const short = doc.createElement('span')
    short.className = SHORT
    short.setAttribute('aria-hidden', 'true')
    short.textContent = o.short
    label.append(long, short)
  } else label.append(o.label)
  b.append(label)
  return b
}

function optionElements(doc: Document, options: SegmentedOption[], value: string | null | undefined, role: SegmentedRole): HTMLButtonElement[] {
  const stop = focusableIndex(options, value)
  return options.map((o, i) => optionElement(doc, o, o.value === value && !o.disabled, i === stop, role))
}

/** Builds the switch, the same HTML as Segmented.astro. Give it its behaviour with `enhanceSegmented()`. */
export function segmented(p: SegmentedProps, doc: Document = document): HTMLElement {
  const root = doc.createElement('div')
  setAttrs(root, segmentedRootAttrs(p))
  const track = doc.createElement('div')
  track.className = TRACK
  const thumb = doc.createElement('span')
  thumb.className = THUMB
  thumb.setAttribute('aria-hidden', 'true')
  track.append(thumb, ...optionElements(doc, p.options, p.value, p.role ?? 'radio'))
  root.append(track)
  return root
}

/* --- Pure arithmetic, apart from the page, so it can be tested without a layout. --- */

export interface Box {
  offsetLeft: number
  offsetTop: number
  offsetWidth: number
  offsetHeight: number
}

/** Where the thumb goes: over the option, measured from the track's corner (the option's offset parent). */
export function thumbBox(option: Box): { x: number; y: number; width: number; height: number } {
  return { x: option.offsetLeft, y: option.offsetTop, width: option.offsetWidth, height: option.offsetHeight }
}

/** The thumb's inline style for a box. */
export function thumbStyle(b: { x: number; y: number; width: number; height: number }): { transform: string; width: string; height: string } {
  return { transform: `translate(${b.x}px, ${b.y}px)`, width: `${b.width}px`, height: `${b.height}px` }
}

/**
 * The scroll position that shows the item [start, start + size) in a view `view` wide now scrolled to `scroll`, with
 * `margin` to spare at the edge it comes in from; unchanged when the item is already in view.
 */
export function scrollToShow(scroll: number, view: number, start: number, size: number, margin = 0): number {
  if (size + 2 * margin >= view) return Math.max(0, start - margin)
  if (start - margin < scroll) return Math.max(0, start - margin)
  if (start + size + margin > scroll + view) return start + size + margin - view
  return scroll
}

/**
 * The option a key goes to from option `from`, passing over disabled ones: the arrows go round, Home and End to the
 * first and last that can be chosen. Null for any other key, or when none can be chosen.
 */
export function keyTarget(key: string, from: number, disabled: boolean[], role: SegmentedRole = 'radio', orientation: SegmentedOrientation = 'horizontal'): number | null {
  const n = disabled.length
  const open = (i: number) => !disabled[i]
  if (!disabled.some((d) => !d)) return null
  if (key === 'Home') return disabled.findIndex((d) => !d)
  if (key === 'End') return disabled.findLastIndex((d) => !d)
  // A tab list goes along its own direction only (sideways, or up and down when vertical); a radio group moves with all
  // four arrows, as radio buttons do.
  const vertical = orientation === 'vertical'
  const along = (k: string) => role === 'radio' || (vertical ? k === 'ArrowDown' || k === 'ArrowUp' : k === 'ArrowRight' || k === 'ArrowLeft')
  const forward = (key === 'ArrowRight' || key === 'ArrowDown') && along(key)
  const back = (key === 'ArrowLeft' || key === 'ArrowUp') && along(key)
  if (!forward && !back) return null
  const step = forward ? 1 : -1
  let i = from
  for (let k = 0; k < n; k++) {
    i = (i + step + n) % n
    if (open(i)) return i
  }
  return null
}

/* --- Behaviour. --- */

type Listener = NonNullable<EnhanceOptions['onChange']>
const controllers = new WeakMap<HTMLElement, { controller: SegmentedController; listeners: Listener[] }>()

const reducedMotion = (win: Window | null): boolean => !!win?.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/**
 * Gives a switch (from Segmented.astro or `segmented()`) its behaviour: clicks and keys choose, the thumb follows, a
 * `change` event (detail: `{ value, previous }`) and `onChange` say what was chosen. Calling it again on the same switch
 * returns the same controller, adding `onChange`.
 */
export function enhanceSegmented(root: HTMLElement, opts: EnhanceOptions = {}): SegmentedController {
  const known = controllers.get(root)
  if (known) {
    if (opts.onChange) known.listeners.push(opts.onChange)
    return known.controller
  }
  const listeners: Listener[] = opts.onChange ? [opts.onChange] : []

  const doc = root.ownerDocument
  const win = doc.defaultView
  const role: SegmentedRole = root.getAttribute('role') === 'tablist' ? 'tab' : 'radio'
  const stateAttr = role === 'tab' ? 'aria-selected' : 'aria-checked'
  const orientation = (): SegmentedOrientation => (root.getAttribute('aria-orientation') === 'vertical' ? 'vertical' : 'horizontal')
  // Only a row scrolls (sideways); a column is as tall as its options.
  const row = () => orientation() === 'horizontal'
  const track = root.querySelector<HTMLElement>(`.${TRACK}`) ?? root
  let thumb = track.querySelector<HTMLElement>(`.${THUMB}`)
  if (!thumb) {
    thumb = doc.createElement('span')
    thumb.className = THUMB
    thumb.setAttribute('aria-hidden', 'true')
    track.prepend(thumb)
  }
  const pill = thumb

  const buttons = (): HTMLButtonElement[] => [...track.querySelectorAll<HTMLButtonElement>(`.${OPTION}`)]
  const isDisabled = (b: HTMLElement) => b.getAttribute('aria-disabled') === 'true' || (b as HTMLButtonElement).disabled
  const chosenButton = () => buttons().find((b) => b.getAttribute(stateAttr) === 'true') ?? null
  const valueOf = (b: HTMLElement | null) => (b ? (b.dataset.value ?? '') : null)

  // The thumb jumps (no transition) until it has been placed once, and whenever it is placed without `animate`.
  const place = (animate: boolean) => {
    const b = chosenButton()
    root.toggleAttribute('data-empty', !b)
    if (!b) return
    if (!animate) pill.removeAttribute('data-ready')
    const s = thumbStyle(thumbBox(b))
    pill.style.transform = s.transform
    pill.style.width = s.width
    pill.style.height = s.height
    if (!animate) {
      // Commit the jump before the transition is turned back on.
      void pill.offsetWidth
      win?.requestAnimationFrame(() => pill.setAttribute('data-ready', ''))
    }
  }

  // Edges where more options are hidden, for the fades (segmented.css).
  const edges = () => {
    if (!row()) {
      root.removeAttribute('data-more-start')
      root.removeAttribute('data-more-end')
      return
    }
    const max = root.scrollWidth - root.clientWidth
    root.toggleAttribute('data-more-start', max > 1 && root.scrollLeft > 1)
    root.toggleAttribute('data-more-end', max > 1 && root.scrollLeft < max - 1)
  }

  const reveal = (b: HTMLElement, smooth: boolean) => {
    if (!row() || root.scrollWidth <= root.clientWidth) return
    const margin = Math.min(32, root.clientWidth / 4)
    const left = scrollToShow(root.scrollLeft, root.clientWidth, b.offsetLeft, b.offsetWidth, margin)
    if (left === root.scrollLeft) return
    if (typeof root.scrollTo === 'function') root.scrollTo({ left, behavior: smooth && !reducedMotion(win) ? 'smooth' : 'auto' })
    else root.scrollLeft = left
  }

  const mark = (target: HTMLButtonElement | null) => {
    const all = buttons()
    const stop = target ?? all.find((b) => !isDisabled(b)) ?? null
    for (const b of all) {
      b.setAttribute(stateAttr, String(b === target))
      b.tabIndex = b === stop ? 0 : -1
    }
  }

  const select = (value: string, o: SelectOptions = {}): boolean => {
    const target = buttons().find((b) => (b.dataset.value ?? '') === value)
    if (!target || isDisabled(target)) return false
    const before = chosenButton()
    if (o.focus) target.focus({ preventScroll: true })
    if (target === before) return false
    const previous = valueOf(before)
    mark(target)
    place(o.animate !== false)
    reveal(target, o.animate !== false)
    if (!o.silent) {
      const detail: SegmentedChangeDetail = { value, previous }
      for (const f of listeners) f(value, detail)
      root.dispatchEvent(new CustomEvent<SegmentedChangeDetail>('change', { bubbles: true, detail }))
    }
    return true
  }

  const onClick = (e: Event) => {
    const b = (e.target as Element | null)?.closest<HTMLButtonElement>(`.${OPTION}`)
    if (!b || !track.contains(b) || isDisabled(b)) return
    select(b.dataset.value ?? '')
  }
  const onKey = (e: KeyboardEvent) => {
    const b = (e.target as Element | null)?.closest<HTMLButtonElement>(`.${OPTION}`)
    if (!b || e.altKey || e.ctrlKey || e.metaKey) return
    const all = buttons()
    const to = keyTarget(e.key, all.indexOf(b), all.map(isDisabled), role, orientation())
    if (to === null) return
    e.preventDefault()
    const target = all[to]
    if (select(target.dataset.value ?? '', { focus: true })) return
    target.focus({ preventScroll: true })
    reveal(target, true)
  }
  // A mouse wheel turns a long row sideways, while there is more of it that way; past the end the page scrolls.
  const onWheel = (e: WheelEvent) => {
    if (!row() || e.deltaX || !e.deltaY || e.ctrlKey) return
    const max = root.scrollWidth - root.clientWidth
    if (max <= 1) return
    if ((e.deltaY < 0 && root.scrollLeft <= 0) || (e.deltaY > 0 && root.scrollLeft >= max - 1)) return
    e.preventDefault()
    root.scrollLeft += e.deltaY
  }
  // With short words to fall back on: the full ones while they fit, else the short ones (`data-short`). Measured with
  // the full words each time, before the page is drawn, so the switch goes back to them once there is room.
  const fit = () => {
    if (!track.querySelector(`.${SHORT}`)) return root.removeAttribute('data-short')
    root.removeAttribute('data-short')
    root.toggleAttribute('data-short', root.scrollWidth > root.clientWidth + 1)
  }
  const onResize = () => {
    fit()
    place(false)
    edges()
  }

  root.addEventListener('click', onClick)
  root.addEventListener('keydown', onKey)
  root.addEventListener('wheel', onWheel, { passive: false })
  root.addEventListener('scroll', edges, { passive: true })
  const ro = typeof win?.ResizeObserver === 'function' ? new win.ResizeObserver(onResize) : null
  ro?.observe(root)
  ro?.observe(track)
  // The switch is as wide as its words: it is the room around it that says when the full words fit again.
  if (root.parentElement) ro?.observe(root.parentElement)
  // The widths change once the fonts are in.
  void doc.fonts?.ready?.then(onResize)

  root.setAttribute('data-enhanced', '')
  mark(chosenButton())
  fit()
  place(false)
  const first = chosenButton()
  if (first) reveal(first, false)
  edges()

  const controller: SegmentedController = {
    root,
    get value() {
      return valueOf(chosenButton())
    },
    select,
    setOptions(options, value = null) {
      for (const b of buttons()) b.remove()
      track.append(...optionElements(doc, options, value, role))
      fit()
      place(false)
      const b = chosenButton()
      if (b) reveal(b, false)
      edges()
    },
    refresh: onResize,
    setOrientation(o) {
      if (o === orientation()) return
      if (o === 'vertical') {
        root.setAttribute('aria-orientation', 'vertical')
        root.setAttribute('data-orientation', 'vertical')
      } else {
        root.removeAttribute('aria-orientation')
        root.removeAttribute('data-orientation')
        root.scrollLeft = 0
      }
      onResize()
      const b = chosenButton()
      if (b) reveal(b, false)
    },
    destroy() {
      root.removeEventListener('click', onClick)
      root.removeEventListener('keydown', onKey)
      root.removeEventListener('wheel', onWheel)
      root.removeEventListener('scroll', edges)
      ro?.disconnect()
      root.removeAttribute('data-enhanced')
      root.removeAttribute('data-short')
      controllers.delete(root)
    },
  }
  controllers.set(root, { controller, listeners })
  return controller
}

/** Enhances every switch under `scope` not yet enhanced (Segmented.astro runs this on its page). */
export function enhanceAllSegmented(scope: ParentNode = document): SegmentedController[] {
  return [...scope.querySelectorAll<HTMLElement>(`.${ROOT}`)].map((el) => enhanceSegmented(el))
}
