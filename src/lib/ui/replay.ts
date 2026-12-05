/*
 * A replay player (`ui-replay`): plays a list of steps one after another, and lets the reader pause, step back and
 * forth, jump to any step on the timeline and change the speed. Styles: components/ui/replay.css. The same HTML comes
 * from components/ui/Replay.astro (for pages made when the site is built) and from `replay()` below (for parts made in
 * the browser); `enhanceReplay()` gives either one its behaviour and its steps.
 *
 * It only knows how a list of steps is played, not what a step is: the page draws each step itself, in the stage
 * (`render`, or `onStep`), and gives each step's words, which screen readers hear (`aria-live`) as the step is shown;
 * `caption` may lay those words out for the eye (the plain label kept beside them for screen readers).
 * A penalty shoot-out, a lesson or a card game are all lists of steps:
 *
 * - steps with a moment (`at`, in ms: an offset from the start, or a time since the epoch; only the differences count)
 *   are played with their real gaps, a gap longer than `maxMs` cut down to it and one shorter than `minMs` stretched;
 * - steps without one (`at` left out or null) are played `fixedMs` apart.
 *
 * Keys, anywhere in the player: Space plays or pauses, the left and right arrows go a step back or forth, Home and End
 * to the first and last step. When it reaches the last step it stops there; playing again starts from the first.
 * Paused in the middle of a step, playing again waits only what was left of it; so does a new speed. A page whose step
 * moves (`onPlayChange`, `onSpeedChange`) can stop and speed its movement the same way.
 *
 * Nothing in the player moves from step to step: the caption keeps the height of the tallest step's words (at most
 * three lines, the rest cut short for the eye; screen readers hear all of it), and the stage the height of the tallest
 * step (`steadyStage`). Both are measured once for the width the player has, by drawing every step out of sight, and
 * again when the width changes; so the controls under them, and whatever is beside the player, stay where they are.
 */
import { button, buttonAttrs, setButtonLabel } from './button'
import { enhanceSegmented, segmented, type SegmentedController } from './segmented'

export interface ReplayStep {
  /** What happens in this step, in words: shown under the stage and read out by screen readers. */
  label: string
  /** When it happened, in ms (an offset from the start, or since the epoch); null or left out when not known. */
  at?: number | null
}

export interface ReplayTiming {
  /** The gap after a step without a moment (or before one), in ms at 1×. Default 1200. */
  fixedMs?: number
  /** Real gaps shorter than this are stretched to it. Default 400. */
  minMs?: number
  /** Real gaps longer than this are cut down to it. Default 3000. */
  maxMs?: number
}

export interface ReplayLook {
  /** What is replayed, for screen readers ("这场比赛的回放"). */
  label: string
  /** The speeds offered, in the order shown. Default 0.5×, 1×, 2×. */
  speeds?: number[]
  /** The speed chosen at first. Default 1. */
  speed?: number
  /** More classes, for its place in the page. */
  className?: string
}

export interface StepContext {
  /** True when the step should be drawn at once, with no movement: a jump, a step back, or reduced motion. */
  instant: boolean
  /** Whether the player is playing on by itself. */
  playing: boolean
  /**
   * The step is drawn at once because the reader jumped to it (the timeline, a step back, Home or End, the first step
   * shown), not because of reduced motion. A page that plays a step in phases may still play them, without movement,
   * when only reduced motion asks for it (`instant` true, `jump` false).
   */
  jump?: boolean
  /** The reader asked for reduced motion. */
  reducedMotion?: boolean
  /** The speed it plays at (1 is 1×), for a page whose step takes its time. */
  speed?: number
}

export interface ReplayOptions {
  steps: ReplayStep[]
  timing?: ReplayTiming
  /**
   * The step's words as the eye should see them (names in bold, a number in a badge…), in place of the plain label
   * under the stage. Screen readers still hear the label: it is kept beside them, for them only.
   */
  caption?: (index: number, step: ReplayStep) => Node
  /** Draws step `index` in the stage. */
  render?: (stage: HTMLElement, index: number, step: ReplayStep, ctx: StepContext) => void
  /** Called after each step is drawn. */
  onStep?: (index: number, step: ReplayStep, ctx: StepContext) => void
  /** Called when it starts or stops playing by itself. */
  onPlayChange?: (playing: boolean) => void
  /** Called when the speed changes. */
  onSpeedChange?: (speed: number) => void
  /** The step shown first. Default 0. */
  start?: number
  /** Start playing at once. Default false. */
  autoplay?: boolean
  /**
   * Keep the stage as tall as its tallest step (measured by drawing each step out of sight). Default true; false when
   * the page gives its stage a fixed height itself, so the steps need not be drawn twice.
   */
  steadyStage?: boolean
}

export interface ReplayController {
  readonly root: HTMLElement
  readonly index: number
  readonly playing: boolean
  readonly speed: number
  play(): void
  /** Stops where it is: playing again, the step shown waits only what was left of it. */
  pause(): void
  toggle(): void
  next(): void
  prev(): void
  /** Shows step `index` (kept within the steps); paused. */
  goTo(index: number): void
  setSpeed(speed: number): void
  /** New steps; the player shows `start` (default 0), paused. */
  setSteps(steps: ReplayStep[], start?: number): void
  /**
   * Measures again the tallest step (stage and caption) and keeps the player that tall. Done by itself when it is first
   * shown and whenever its width changes; call it when something else changes the steps' size (fonts, say).
   */
  measure(): void
  /** Stops playing and listening; the HTML stays. */
  destroy(): void
}

export const DEFAULT_SPEEDS = [0.5, 1, 2]
export const DEFAULT_TIMING: Required<ReplayTiming> = { fixedMs: 1200, minMs: 400, maxMs: 3000 }

const ROOT = 'ui-replay'

/* --- Pure parts, apart from the page, so they can be tested without one. --- */

/** How long step `i` stays before the next one, in ms at 1×: its real gap (kept within bounds) or the fixed one. */
export function stepGap(steps: readonly ReplayStep[], i: number, timing: ReplayTiming = {}): number {
  const t = { ...DEFAULT_TIMING, ...timing }
  const a = steps[i]?.at
  const b = steps[i + 1]?.at
  if (typeof a !== 'number' || typeof b !== 'number' || !Number.isFinite(a) || !Number.isFinite(b)) return t.fixedMs
  return Math.min(t.maxMs, Math.max(t.minMs, b - a))
}

/** A speed as written on its option: 0.5×, 1×, 2×. */
export const speedLabel = (s: number): string => `${s}×`

/** "第 3 步，共 12 步". */
export const positionText = (index: number, count: number): string => `第 ${index + 1} 步，共 ${count} 步`

/** The step a key goes to from `index` of `count`; null for any other key. */
export function replayKeyTarget(key: string, index: number, count: number): number | null {
  if (count < 1) return null
  if (key === 'ArrowLeft') return Math.max(0, index - 1)
  if (key === 'ArrowRight') return Math.min(count - 1, index + 1)
  if (key === 'Home') return 0
  if (key === 'End') return count - 1
  return null
}

/* --- The HTML. --- */

/*
 * The icons, from Lucide (the drawings of @lucide/astro's play, pause, rotate-ccw, step-back and step-forward, the
 * site's one icon set), as Replay.astro draws them: tests/unit/ui/replay.test.ts checks they are the same.
 */
type IconNode = [tag: string, attrs: Record<string, string>][]
export const REPLAY_ICONS: Record<'play' | 'pause' | 'rotate-ccw' | 'step-back' | 'step-forward', IconNode> = {
  play: [['path', { d: 'M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z' }]],
  pause: [
    ['rect', { x: '14', y: '3', width: '5', height: '18', rx: '1' }],
    ['rect', { x: '5', y: '3', width: '5', height: '18', rx: '1' }],
  ],
  'rotate-ccw': [
    ['path', { d: 'M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8' }],
    ['path', { d: 'M3 3v5h5' }],
  ],
  'step-back': [
    ['path', { d: 'M13.971 4.285A2 2 0 0 1 17 6v12a2 2 0 0 1-3.029 1.715l-9.997-5.998a2 2 0 0 1-.003-3.432z' }],
    ['path', { d: 'M21 20V4' }],
  ],
  'step-forward': [
    ['path', { d: 'M10.029 4.285A2 2 0 0 0 7 6v12a2 2 0 0 0 3.029 1.715l9.997-5.998a2 2 0 0 0 .003-3.432z' }],
    ['path', { d: 'M3 4v16' }],
  ],
}

/** The size the player's icons are drawn at, here and in Replay.astro. */
export const REPLAY_ICON_SIZE = 16

const SVG_NS = 'http://www.w3.org/2000/svg'

/** An icon as @lucide/astro draws it. */
function icon(doc: Document, name: keyof typeof REPLAY_ICONS, extra: Record<string, string> = {}): SVGSVGElement {
  const svg = doc.createElementNS(SVG_NS, 'svg')
  const attrs: Record<string, string> = {
    xmlns: SVG_NS,
    width: String(REPLAY_ICON_SIZE),
    height: String(REPLAY_ICON_SIZE),
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '2',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    class: `lucide lucide-${name}`,
    'aria-hidden': 'true',
    ...extra,
  }
  for (const [k, v] of Object.entries(attrs)) svg.setAttribute(k, v)
  for (const [tag, a] of REPLAY_ICONS[name]) {
    const child = doc.createElementNS(SVG_NS, tag)
    for (const [k, v] of Object.entries(a)) child.setAttribute(k, v)
    svg.append(child)
  }
  return svg
}

/** The attributes of the player itself; Replay.astro spreads the same. */
export function replayRootAttrs(p: Pick<ReplayLook, 'label' | 'className'>): Record<string, string> {
  return { class: [ROOT, p.className ?? ''].filter(Boolean).join(' '), role: 'group', 'aria-label': p.label, 'data-state': 'paused' }
}

/** The look of the play button (the button's class and data attributes); Replay.astro uses the same. */
export const playButtonAttrs = (): Record<string, string> => buttonAttrs({ variant: 'secondary', size: 'sm', pill: true, className: 'ui-replay__play' })

/** The speed switch's options. */
export const speedOptions = (speeds: number[] = DEFAULT_SPEEDS) => speeds.map((s) => ({ value: String(s), label: speedLabel(s), ariaLabel: `${s} 倍速` }))

/** Builds the player, the same HTML as Replay.astro. Give it its steps and behaviour with `enhanceReplay()`. */
export function replay(p: ReplayLook, doc: Document = document): HTMLElement {
  const root = doc.createElement('div')
  for (const [k, v] of Object.entries(replayRootAttrs(p))) root.setAttribute(k, v)

  const stage = doc.createElement('div')
  stage.className = 'ui-replay__stage'
  stage.tabIndex = 0
  stage.setAttribute('aria-label', '回放画面；空格播放或暂停，左右方向键上一步、下一步')

  const caption = doc.createElement('p')
  caption.className = 'ui-replay__caption'
  caption.setAttribute('aria-live', 'polite')

  const controls = doc.createElement('div')
  controls.className = 'ui-replay__controls'

  const prev = button({ variant: 'quiet', size: 'sm', pill: true, iconOnly: true, ariaLabel: '上一步', icon: icon(doc, 'step-back'), className: 'ui-replay__prev' }, doc)
  const icons = doc.createDocumentFragment()
  icons.append(icon(doc, 'play', { 'data-show': 'paused' }), icon(doc, 'pause', { 'data-show': 'playing' }), icon(doc, 'rotate-ccw', { 'data-show': 'ended' }))
  const play = doc.createElement('button')
  play.type = 'button'
  for (const [k, v] of Object.entries(playButtonAttrs())) play.setAttribute(k, v)
  // The words after the three icons, as Replay.astro has them.
  const words = doc.createElement('span')
  words.className = 'ui-button__label'
  words.textContent = '播放'
  play.append(icons, words)
  const next = button({ variant: 'quiet', size: 'sm', pill: true, iconOnly: true, ariaLabel: '下一步', icon: icon(doc, 'step-forward'), className: 'ui-replay__next' }, doc)

  const scrubber = doc.createElement('input')
  scrubber.type = 'range'
  scrubber.className = 'ui-replay__scrubber'
  scrubber.min = '0'
  scrubber.max = '0'
  scrubber.step = '1'
  scrubber.value = '0'
  scrubber.setAttribute('aria-label', '跳到某一步')

  const count = doc.createElement('span')
  count.className = 'ui-replay__count'
  count.setAttribute('aria-hidden', 'true')

  const speeds = p.speeds ?? DEFAULT_SPEEDS
  const speed = segmented({ label: '播放速度', options: speedOptions(speeds), value: String(p.speed ?? 1), size: 'sm' }, doc)
  speed.classList.add('ui-replay__speed')

  const buttons = doc.createElement('div')
  buttons.className = 'ui-replay__buttons'
  buttons.append(prev, play, next)
  controls.append(buttons, scrubber, count, speed)
  root.append(stage, caption, controls)
  return root
}

/* --- Behaviour. --- */

const reducedMotion = (win: Window | null): boolean => !!win?.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/** The CSS variables (replay.css) the measured heights are kept in. */
export const STAGE_HEIGHT_VAR = '--ui-replay-stage-height'
export const CAPTION_HEIGHT_VAR = '--ui-replay-caption-height'

const controllers = new WeakMap<HTMLElement, ReplayController>()

/**
 * Gives a player (from Replay.astro or `replay()`) its steps and behaviour, and shows the first step (or `start`).
 * Calling it again on the same player gives it the new steps and returns the same controller.
 */
export function enhanceReplay(root: HTMLElement, opts: ReplayOptions): ReplayController {
  const known = controllers.get(root)
  if (known) {
    known.destroy()
  }
  const doc = root.ownerDocument
  const win = doc.defaultView
  const stage = root.querySelector<HTMLElement>('.ui-replay__stage')!
  const caption = root.querySelector<HTMLElement>('.ui-replay__caption')!
  const prevButton = root.querySelector<HTMLButtonElement>('.ui-replay__prev')!
  const playButton = root.querySelector<HTMLButtonElement>('.ui-replay__play')!
  const nextButton = root.querySelector<HTMLButtonElement>('.ui-replay__next')!
  const scrubber = root.querySelector<HTMLInputElement>('.ui-replay__scrubber')!
  const count = root.querySelector<HTMLElement>('.ui-replay__count')!
  const speedRow = root.querySelector<HTMLElement>('.ui-replay__speed')

  let steps = opts.steps
  let index = 0
  let playing = false
  let timer: ReturnType<typeof setTimeout> | null = null
  let speedSwitch: SegmentedController | null = null
  let speed = Number(speedRow?.querySelector('[aria-checked="true"]')?.getAttribute('data-value') ?? 1) || 1

  const last = () => Math.max(0, steps.length - 1)
  const ended = () => !playing && steps.length > 0 && index === last() && steps.length > 1

  const paint = () => {
    const state = playing ? 'playing' : ended() ? 'ended' : 'paused'
    root.dataset.state = state
    setButtonLabel(playButton, state === 'playing' ? '暂停' : state === 'ended' ? '重播' : '播放')
    prevButton.disabled = index <= 0
    nextButton.disabled = index >= last()
    playButton.disabled = steps.length < 2
    scrubber.max = String(last())
    scrubber.value = String(index)
    scrubber.disabled = steps.length < 2
    const where = steps.length ? positionText(index, steps.length) : ''
    scrubber.setAttribute('aria-valuetext', where)
    count.textContent = steps.length ? `${index + 1} / ${steps.length}` : ''
    // As wide as the widest count ("12 / 12"), so the timeline beside it keeps its length.
    root.style.setProperty('--ui-replay-count-digits', String(String(Math.max(1, steps.length)).length))
    // How far along, for the timeline's filled part (replay.css).
    root.style.setProperty('--ui-replay-progress', steps.length > 1 ? String(index / last()) : '0')
  }

  // The caption's words for the eye (the plain label is kept beside them for screen readers).
  const seenCaption = (i: number, step: ReplayStep): HTMLElement => {
    const seen = doc.createElement('span')
    seen.className = 'ui-replay__caption-seen'
    seen.setAttribute('aria-hidden', 'true')
    seen.append(opts.caption!(i, step))
    return seen
  }

  const show = (i: number, instant: boolean) => {
    if (!steps.length) {
      stage.replaceChildren()
      caption.textContent = ''
      paint()
      return
    }
    index = Math.max(0, Math.min(last(), i))
    waited = 0
    const step = steps[index]
    const still = reducedMotion(win)
    const ctx: StepContext = { instant: instant || still, playing, jump: instant, reducedMotion: still, speed }
    opts.render?.(stage, index, step, ctx)
    if (opts.caption) {
      const seen = seenCaption(index, step)
      const heard = doc.createElement('span')
      heard.className = 'sr-only'
      heard.textContent = step.label
      caption.replaceChildren(seen, heard)
    } else caption.textContent = step.label
    paint()
    opts.onStep?.(index, step, ctx)
  }

  const clear = () => {
    if (timer !== null) clearTimeout(timer)
    timer = null
  }

  // Out of sight, as wide as the player: every step is drawn in it once to find the tallest (replay.css).
  const probe = doc.createElement('div')
  probe.className = 'ui-replay__probe'
  probe.setAttribute('aria-hidden', 'true')
  probe.inert = true
  root.append(probe)
  const steadyStage = opts.steadyStage !== false
  let measuredWidth = -1

  const measure = () => {
    const probeStage = doc.createElement('div')
    probeStage.className = 'ui-replay__stage'
    const probeCaption = doc.createElement('p')
    probeCaption.className = 'ui-replay__caption'
    probe.replaceChildren(probeStage, probeCaption)
    let stageHeight = 0
    let captionHeight = 0
    steps.forEach((step, i) => {
      if (steadyStage && opts.render) {
        opts.render(probeStage, i, step, { instant: true, playing: false, jump: true, reducedMotion: reducedMotion(win), speed })
        stageHeight = Math.max(stageHeight, probeStage.getBoundingClientRect().height)
      }
      probeCaption.replaceChildren(opts.caption ? seenCaption(i, step) : doc.createTextNode(step.label))
      captionHeight = Math.max(captionHeight, probeCaption.getBoundingClientRect().height)
    })
    probe.replaceChildren()
    measuredWidth = probe.getBoundingClientRect().width
    const keep = (name: string, px: number) => (px > 0 ? root.style.setProperty(name, `${Math.ceil(px)}px`) : root.style.removeProperty(name))
    keep(STAGE_HEIGHT_VAR, stageHeight)
    keep(CAPTION_HEIGHT_VAR, captionHeight)
  }
  // Measured when the player has a width (it may be made before it is in the page), and again when that changes.
  const measureIfResized = () => {
    const width = probe.getBoundingClientRect().width
    if (width > 0 && width !== measuredWidth) measure()
  }
  const Observer = win?.ResizeObserver
  // The probe is as wide as the player but has no height of its own, so measuring (which changes the player's height)
  // does not set the observer off again.
  const observer = typeof Observer === 'function' ? new Observer(() => measureIfResized()) : null
  observer?.observe(probe)
  let alive = true
  void doc.fonts?.ready?.then(() => {
    if (alive && measuredWidth > 0) measure()
  })

  // How long the step shown has been waited on, in ms at 1×, so a pause or a new speed carries on from there.
  let waited = 0
  let waitFrom = 0
  const stopWaiting = () => {
    if (timer !== null) waited += (Date.now() - waitFrom) * speed
    clear()
  }

  const schedule = () => {
    clear()
    if (!playing) return
    if (index >= last()) {
      setPlaying(false)
      return
    }
    waitFrom = Date.now()
    timer = setTimeout(() => {
      timer = null
      if (!playing) return
      show(index + 1, false)
      schedule()
    }, Math.max(0, stepGap(steps, index, opts.timing) - waited) / speed)
  }

  const setPlaying = (on: boolean) => {
    if (on === playing) return paint()
    playing = on
    if (!on) stopWaiting()
    paint()
    opts.onPlayChange?.(on)
  }

  const play = () => {
    if (steps.length < 2) return
    // From the end: again from the start.
    if (index >= last()) show(0, true)
    setPlaying(true)
    schedule()
  }
  const pause = () => setPlaying(false)
  const toggle = () => (playing ? pause() : play())
  const goTo = (i: number, instant = true) => {
    setPlaying(false)
    show(i, instant)
  }
  const next = () => goTo(index + 1, false)
  const prev = () => goTo(index - 1, true)

  const onPlay = () => toggle()
  const onPrev = () => prev()
  const onNext = () => next()
  const onScrub = () => goTo(Number(scrubber.value))
  const onKey = (e: KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return
    const target = e.target as Element | null
    // The speed switch has its own arrow keys, and so has the timeline (it moves a step, through onScrub).
    const own = target?.closest('.ui-segmented, input')
    if (e.key === ' ' || e.key === 'Spacebar') {
      // A button pressed with Space does its own thing; anywhere else Space plays or pauses.
      if (target?.closest('button, a, .ui-segmented')) return
      e.preventDefault()
      toggle()
      return
    }
    if (own) return
    const to = replayKeyTarget(e.key, index, steps.length)
    if (to === null) return
    e.preventDefault()
    if (e.key === 'ArrowRight' && to === index + 1) next()
    else goTo(to)
  }

  playButton.addEventListener('click', onPlay)
  prevButton.addEventListener('click', onPrev)
  nextButton.addEventListener('click', onNext)
  scrubber.addEventListener('input', onScrub)
  root.addEventListener('keydown', onKey)
  if (speedRow) {
    speedSwitch = enhanceSegmented(speedRow, {
      onChange: (v) => controller.setSpeed(Number(v)),
    })
  }

  root.setAttribute('data-enhanced', '')

  const controller: ReplayController = {
    root,
    get index() {
      return index
    },
    get playing() {
      return playing
    },
    get speed() {
      return speed
    },
    play,
    pause,
    toggle,
    next,
    prev,
    goTo: (i) => goTo(i),
    setSpeed(s) {
      if (!(s > 0)) return
      // What is left of the step shown now is waited at the new speed.
      if (playing) stopWaiting()
      speed = s
      speedSwitch?.select(String(s), { silent: true })
      opts.onSpeedChange?.(s)
      if (playing) schedule()
    },
    setSteps(list, start = 0) {
      setPlaying(false)
      steps = list
      measuredWidth = -1
      measureIfResized()
      show(start, true)
    },
    measure,
    destroy() {
      clear()
      alive = false
      observer?.disconnect()
      probe.remove()
      playing = false
      playButton.removeEventListener('click', onPlay)
      prevButton.removeEventListener('click', onPrev)
      nextButton.removeEventListener('click', onNext)
      scrubber.removeEventListener('input', onScrub)
      root.removeEventListener('keydown', onKey)
      root.removeAttribute('data-enhanced')
      controllers.delete(root)
    },
  }
  controllers.set(root, controller)

  measureIfResized()
  show(opts.start ?? 0, true)
  if (opts.autoplay) play()
  return controller
}
