// @vitest-environment happy-dom
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CAPTION_HEIGHT_VAR, enhanceReplay, positionText, replay, REPLAY_ICONS, replayKeyTarget, STAGE_HEIGHT_VAR, stepGap, type ReplayStep, type StepContext } from '../../../src/lib/ui/replay'

const ICONS_DIR = join(dirname(fileURLToPath(import.meta.url)), '../../../node_modules/@lucide/astro/src/icons')

const fixed: ReplayStep[] = [{ label: '开始' }, { label: '第一步' }, { label: '第二步' }, { label: '结束' }]

const q = <T extends Element = HTMLElement>(root: HTMLElement, s: string) => root.querySelector<T>(s)!
const key = (el: Element, k: string) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }))

describe('replay: the HTML', () => {
  it('is a group with a stage, a caption read out, and the controls made of the shared button and switch', () => {
    const root = replay({ label: '这场比赛的回放' })
    expect(root.className).toBe('ui-replay')
    expect(root.getAttribute('role')).toBe('group')
    expect(root.getAttribute('aria-label')).toBe('这场比赛的回放')
    expect(q(root, '.ui-replay__stage').tabIndex).toBe(0)
    expect(q(root, '.ui-replay__caption').getAttribute('aria-live')).toBe('polite')
    for (const s of ['.ui-replay__prev', '.ui-replay__play', '.ui-replay__next']) expect(q(root, s).classList.contains('ui-button')).toBe(true)
    expect(q(root, '.ui-replay__prev').getAttribute('aria-label')).toBe('上一步')
    expect(q(root, '.ui-replay__next').getAttribute('aria-label')).toBe('下一步')
    expect(q(root, '.ui-replay__play').textContent).toBe('播放')
    // The words after the icons (one shown at a time), as in Replay.astro.
    expect([...q(root, '.ui-replay__play').children].map((c) => c.getAttribute('data-show') ?? c.className)).toEqual(['paused', 'playing', 'ended', 'ui-button__label'])
    expect(q<HTMLInputElement>(root, '.ui-replay__scrubber').type).toBe('range')
    const speed = q(root, '.ui-replay__speed')
    expect(speed.classList.contains('ui-segmented')).toBe(true)
    expect([...speed.querySelectorAll('.ui-segmented__option')].map((b) => b.textContent)).toEqual(['0.5×', '1×', '2×'])
    expect(speed.querySelector('[aria-checked="true"]')?.getAttribute('data-value')).toBe('1')
    // Every icon is hidden from screen readers; the words are on the buttons.
    for (const svg of root.querySelectorAll('svg')) expect(svg.getAttribute('aria-hidden')).toBe('true')
  })

  it('draws the same Lucide icons as @lucide/astro', () => {
    for (const [name, nodes] of Object.entries(REPLAY_ICONS)) {
      const file = readFileSync(join(ICONS_DIR, `${name}.ts`), 'utf8')
      const data = JSON.parse(file.match(/const iconData: LucideIconData = (\{.*\});/)![1]) as { node: [string, Record<string, string>][] }
      expect(nodes, name).toEqual(data.node)
    }
  })
})

describe('replay: timing', () => {
  it('steps without a moment are a fixed gap apart', () => {
    expect(stepGap(fixed, 0)).toBe(1200)
    expect(stepGap(fixed, 0, { fixedMs: 900 })).toBe(900)
    // One of the two without a moment (an old card game's step, say): the fixed gap.
    expect(stepGap([{ label: 'a', at: 0 }, { label: 'b', at: null }], 0)).toBe(1200)
  })

  it('steps with moments keep their real gaps, the long ones cut down and the short ones stretched', () => {
    const steps = [0, 1500, 1600, 61_600].map((at) => ({ label: '', at }))
    expect(stepGap(steps, 0)).toBe(1500)
    expect(stepGap(steps, 1)).toBe(400)
    expect(stepGap(steps, 2)).toBe(3000)
    expect(stepGap(steps, 2, { maxMs: 5000 })).toBe(5000)
    // Moments since the epoch work the same.
    const at = Date.parse('2026-12-01T13:00:00Z')
    expect(stepGap([{ label: '', at }, { label: '', at: at + 2000 }], 0)).toBe(2000)
  })

  it('words for where it is, and where a key goes', () => {
    expect(positionText(2, 12)).toBe('第 3 步，共 12 步')
    expect(replayKeyTarget('ArrowRight', 3, 4)).toBe(3)
    expect(replayKeyTarget('ArrowLeft', 0, 4)).toBe(0)
    expect(replayKeyTarget('Home', 2, 4)).toBe(0)
    expect(replayKeyTarget('End', 0, 4)).toBe(3)
    expect(replayKeyTarget('a', 0, 4)).toBeNull()
  })
})

describe('replay: behaviour', () => {
  let root: HTMLElement
  let drawn: { index: number; instant: boolean }[]

  beforeEach(() => {
    vi.useFakeTimers()
    root = replay({ label: '回放' })
    document.body.replaceChildren(root)
    drawn = []
  })
  afterEach(() => vi.useRealTimers())

  const mount = (steps: ReplayStep[] = fixed, extra: Partial<Parameters<typeof enhanceReplay>[1]> = {}) =>
    enhanceReplay(root, {
      steps,
      render: (stage, index, step, ctx) => {
        stage.textContent = step.label
        drawn.push({ index, instant: ctx.instant })
      },
      ...extra,
    })

  it('shows the first step, its words in the caption, paused', () => {
    const c = mount()
    expect(c.index).toBe(0)
    expect(c.playing).toBe(false)
    expect(q(root, '.ui-replay__stage').textContent).toBe('开始')
    expect(q(root, '.ui-replay__caption').textContent).toBe('开始')
    expect(root.dataset.state).toBe('paused')
    expect(q<HTMLButtonElement>(root, '.ui-replay__prev').disabled).toBe(true)
    expect(q<HTMLInputElement>(root, '.ui-replay__scrubber').getAttribute('aria-valuetext')).toBe('第 1 步，共 4 步')
    expect(q(root, '.ui-replay__count').textContent).toBe('1 / 4')
  })

  it('tells the page why a step is drawn at once (a jump, or reduced motion) and the speed it plays at', () => {
    const seen: StepContext[] = []
    const c = mount(fixed, { render: (_s, _i, _step, ctx) => seen.push(ctx) })
    c.setSpeed(2)
    c.next()
    expect(seen.at(-1)).toMatchObject({ instant: false, jump: false, reducedMotion: false, speed: 2 })
    c.goTo(3)
    expect(seen.at(-1)).toMatchObject({ instant: true, jump: true, reducedMotion: false })
    const media = vi.spyOn(window, 'matchMedia').mockImplementation((q: string) => ({ matches: q.includes('reduce'), media: q }) as MediaQueryList)
    c.prev()
    c.next()
    expect(seen.at(-1)).toMatchObject({ instant: true, jump: false, reducedMotion: true })
    media.mockRestore()
  })

  it('lays a step’s words out for the eye when asked, the plain words kept for screen readers', () => {
    const c = mount(fixed, {
      caption: (i, step) => {
        const b = document.createElement('b')
        b.textContent = `${i}:${step.label}`
        return b
      },
    })
    const caption = q(root, '.ui-replay__caption')
    expect(caption.getAttribute('aria-live')).toBe('polite')
    expect(caption.querySelector('.ui-replay__caption-seen')!.getAttribute('aria-hidden')).toBe('true')
    expect(caption.querySelector('.ui-replay__caption-seen b')!.textContent).toBe('0:开始')
    expect(caption.querySelector('.sr-only')!.textContent).toBe('开始')
    c.next()
    expect(caption.querySelector('.ui-replay__caption-seen b')!.textContent).toBe('1:第一步')
    expect(caption.querySelector('.sr-only')!.textContent).toBe('第一步')
  })

  it('plays a step at a time, then stops on the last one; playing again starts over', () => {
    const c = mount()
    q<HTMLButtonElement>(root, '.ui-replay__play').click()
    expect(c.playing).toBe(true)
    expect(root.dataset.state).toBe('playing')
    expect(q(root, '.ui-replay__play').textContent).toBe('暂停')
    vi.advanceTimersByTime(1199)
    expect(c.index).toBe(0)
    vi.advanceTimersByTime(1)
    expect(c.index).toBe(1)
    expect(drawn.at(-1)).toEqual({ index: 1, instant: false })
    vi.advanceTimersByTime(1200 * 5)
    expect(c.index).toBe(3)
    expect(c.playing).toBe(false)
    expect(root.dataset.state).toBe('ended')
    expect(q(root, '.ui-replay__play').textContent).toBe('重播')
    expect(q<HTMLButtonElement>(root, '.ui-replay__next').disabled).toBe(true)
    // 重播: from the first step.
    q<HTMLButtonElement>(root, '.ui-replay__play').click()
    expect(c.index).toBe(0)
    expect(c.playing).toBe(true)
  })

  it('pauses where it is', () => {
    const c = mount()
    c.play()
    vi.advanceTimersByTime(1200)
    c.pause()
    vi.advanceTimersByTime(10_000)
    expect(c.index).toBe(1)
    expect(root.dataset.state).toBe('paused')
  })

  it('steps back and forth with the buttons, and jumps on the timeline, pausing', () => {
    const c = mount()
    c.play()
    q<HTMLButtonElement>(root, '.ui-replay__next').click()
    expect(c.index).toBe(1)
    expect(c.playing).toBe(false)
    expect(drawn.at(-1)).toEqual({ index: 1, instant: false })
    q<HTMLButtonElement>(root, '.ui-replay__prev').click()
    expect(c.index).toBe(0)
    // A step back is drawn at once, without moving.
    expect(drawn.at(-1)).toEqual({ index: 0, instant: true })
    const scrubber = q<HTMLInputElement>(root, '.ui-replay__scrubber')
    scrubber.value = '2'
    scrubber.dispatchEvent(new Event('input', { bubbles: true }))
    expect(c.index).toBe(2)
    expect(drawn.at(-1)).toEqual({ index: 2, instant: true })
    expect(q(root, '.ui-replay__caption').textContent).toBe('第二步')
  })

  it('goes faster or slower with the speed switch, also while playing', () => {
    const c = mount()
    c.play()
    q<HTMLButtonElement>(root, '.ui-replay__speed [data-value="2"]').click()
    expect(c.speed).toBe(2)
    vi.advanceTimersByTime(600)
    expect(c.index).toBe(1)
    q<HTMLButtonElement>(root, '.ui-replay__speed [data-value="0.5"]').click()
    vi.advanceTimersByTime(2399)
    expect(c.index).toBe(1)
    vi.advanceTimersByTime(1)
    expect(c.index).toBe(2)
    c.setSpeed(1)
    expect(root.querySelector('.ui-replay__speed [aria-checked="true"]')?.getAttribute('data-value')).toBe('1')
  })

  it('pauses where it is: playing again, the step waits only what was left of it; a new speed, the rest at it', () => {
    const c = mount()
    c.play()
    vi.advanceTimersByTime(500)
    c.pause()
    vi.advanceTimersByTime(60_000)
    expect(c.index).toBe(0)
    c.play()
    vi.advanceTimersByTime(699)
    expect(c.index).toBe(0)
    vi.advanceTimersByTime(1)
    expect(c.index).toBe(1)
    // Halfway through the next step, twice as fast: the other half in half the time.
    const speeds: number[] = []
    const d = mount(fixed, { onSpeedChange: (s) => speeds.push(s) })
    d.play()
    vi.advanceTimersByTime(600)
    d.setSpeed(2)
    expect(speeds).toEqual([2])
    vi.advanceTimersByTime(299)
    expect(d.index).toBe(0)
    vi.advanceTimersByTime(1)
    expect(d.index).toBe(1)
  })

  it('plays steps with moments by their gaps', () => {
    const c = mount([0, 2000, 2100, 90_000].map((at, i) => ({ label: String(i), at })))
    c.play()
    vi.advanceTimersByTime(1999)
    expect(c.index).toBe(0)
    vi.advanceTimersByTime(1)
    expect(c.index).toBe(1)
    vi.advanceTimersByTime(400)
    expect(c.index).toBe(2)
    vi.advanceTimersByTime(2999)
    expect(c.index).toBe(2)
    vi.advanceTimersByTime(1)
    expect(c.index).toBe(3)
  })

  it('keys: Space plays and pauses, the arrows step, Home and End go to the ends', () => {
    const c = mount()
    const stage = q(root, '.ui-replay__stage')
    key(stage, ' ')
    expect(c.playing).toBe(true)
    key(stage, ' ')
    expect(c.playing).toBe(false)
    key(stage, 'ArrowRight')
    expect(c.index).toBe(1)
    key(stage, 'ArrowLeft')
    expect(c.index).toBe(0)
    key(stage, 'End')
    expect(c.index).toBe(3)
    key(stage, 'Home')
    expect(c.index).toBe(0)
    // On the speed switch the arrows are its own: they choose a speed, not a step.
    key(q(root, '.ui-replay__speed [data-value="1"]'), 'ArrowRight')
    expect(c.index).toBe(0)
    expect(c.speed).toBe(2)
    // Space on a button is the button's.
    key(q(root, '.ui-replay__next'), ' ')
    expect(c.playing).toBe(false)
  })

  it('under reduced motion every step is drawn at once, and it still plays step by step', () => {
    const real = window.matchMedia
    window.matchMedia = ((query: string) => ({ matches: query.includes('reduce'), media: query, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia
    try {
      const c = mount()
      c.play()
      vi.advanceTimersByTime(1200)
      expect(c.index).toBe(1)
      expect(drawn.at(-1)).toEqual({ index: 1, instant: true })
    } finally {
      window.matchMedia = real
    }
  })

  it('takes new steps, and a single step cannot be played', () => {
    const c = mount()
    c.setSteps([{ label: '只有一步' }])
    expect(c.index).toBe(0)
    expect(q<HTMLButtonElement>(root, '.ui-replay__play').disabled).toBe(true)
    c.play()
    expect(c.playing).toBe(false)
    c.setSteps(fixed, 2)
    expect(c.index).toBe(2)
    expect(q(root, '.ui-replay__caption').textContent).toBe('第二步')
  })

  it('calls onStep and onPlayChange, and stops on destroy', () => {
    const steps: number[] = []
    const plays: boolean[] = []
    const c = mount(fixed, { onStep: (i) => steps.push(i), onPlayChange: (p) => plays.push(p) })
    c.play()
    vi.advanceTimersByTime(1200)
    c.destroy()
    vi.advanceTimersByTime(10_000)
    expect(steps).toEqual([0, 1])
    expect(plays).toEqual([true])
    expect(root.hasAttribute('data-enhanced')).toBe(false)
  })
})

describe('replay: the same size at every step', () => {
  // happy-dom lays nothing out: a stage is as tall as the length of what is drawn in it, a caption a line per 10
  // characters, and the player 600 px wide.
  const box = (width: number, height: number) => ({ x: 0, y: 0, top: 0, left: 0, right: width, bottom: height, width, height, toJSON: () => ({}) }) as DOMRect
  let spy: ReturnType<typeof vi.spyOn>
  beforeEach(() => {
    spy = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      if (this.classList.contains('ui-replay__probe')) return box(600, 0)
      if (this.classList.contains('ui-replay__stage')) return box(600, 100 + 10 * (this.textContent ?? '').length)
      if (this.classList.contains('ui-replay__caption')) return box(600, 24 * Math.ceil(Math.max(1, (this.textContent ?? '').length) / 10))
      return box(0, 0)
    })
  })
  afterEach(() => spy.mockRestore())

  const steps: ReplayStep[] = [{ label: '短' }, { label: '一句长得多的话，要占三行的字幕呀' }, { label: '中等长度' }]

  it('keeps the stage and the caption as tall as the tallest step, drawn out of sight, whichever step is shown', () => {
    const root = replay({ label: '回放' })
    document.body.replaceChildren(root)
    const drawnIn: Element[] = []
    const c = enhanceReplay(root, { steps, render: (stage, _i, step) => { stage.textContent = step.label; drawnIn.push(stage) } })
    // Every step drawn once in the probe (not the stage seen), then the first in the stage.
    const probe = root.querySelector('.ui-replay__probe')!
    expect(probe.getAttribute('aria-hidden')).toBe('true')
    expect(drawnIn.length).toBe(steps.length + 1)
    expect(drawnIn.slice(0, 3).every((s) => s !== root.querySelector(':scope > .ui-replay__stage'))).toBe(true)
    expect(probe.childElementCount).toBe(0)
    const tallest = `${100 + 10 * steps[1].label.length}px`
    for (let i = 0; i < steps.length; i++) {
      c.goTo(i)
      expect(root.style.getPropertyValue(STAGE_HEIGHT_VAR)).toBe(tallest)
      expect(root.style.getPropertyValue(CAPTION_HEIGHT_VAR)).toBe('48px')
    }
    // The count is as wide as its widest.
    expect(root.style.getPropertyValue('--ui-replay-count-digits')).toBe('1')
    c.destroy()
    expect(root.querySelector('.ui-replay__probe')).toBeNull()
  })

  it('leaves the stage alone when the page fixes its height (steadyStage: false), still measuring the caption', () => {
    const root = replay({ label: '回放' })
    document.body.replaceChildren(root)
    let draws = 0
    enhanceReplay(root, { steps, steadyStage: false, render: (stage, _i, step) => { stage.textContent = step.label; draws++ } })
    expect(draws).toBe(1)
    expect(root.style.getPropertyValue(STAGE_HEIGHT_VAR)).toBe('')
    expect(root.style.getPropertyValue(CAPTION_HEIGHT_VAR)).toBe('48px')
  })

  it('takes its heights from the variables, the caption at most three lines (replay.css)', () => {
    const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../../../src/components/ui/replay.css'), 'utf8')
    expect(css).toMatch(/\.ui-replay__stage \{[^}]*min-height: var\(--ui-replay-stage-height/)
    expect(css).toMatch(/\.ui-replay__caption \{[^}]*min-height: var\(--ui-replay-caption-height[^}]*-webkit-line-clamp: 3/)
  })
})
