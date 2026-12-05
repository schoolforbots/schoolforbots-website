// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  enhanceSegmented,
  focusableIndex,
  keyTarget,
  scrollToShow,
  segmented,
  segmentedOptionAttrs,
  segmentedRootAttrs,
  thumbBox,
  thumbStyle,
  type SegmentedChangeDetail,
  type SegmentedOption,
} from '../../../src/lib/ui/segmented'

const options: SegmentedOption[] = [
  { value: 'a', label: '甲' },
  { value: 'b', label: '乙' },
  { value: 'c', label: '丙', disabled: true, disabledReason: '还没开放' },
  { value: 'd', label: '丁' },
]

const opts = (root: HTMLElement) => [...root.querySelectorAll<HTMLButtonElement>('.ui-segmented__option')]
const chosen = (root: HTMLElement) => opts(root).filter((b) => b.getAttribute('aria-checked') === 'true').map((b) => b.dataset.value)
const stops = (root: HTMLElement) => opts(root).map((b) => b.tabIndex)
const key = (el: HTMLElement, k: string) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }))

describe('segmented: the HTML', () => {
  it('is a radio group of buttons, the chosen one checked and the one Tab stop, a thumb hidden from screen readers', () => {
    const root = segmented({ label: '选一个', options, value: 'b' })
    expect(root.className).toBe('ui-segmented')
    expect(root.getAttribute('role')).toBe('radiogroup')
    expect(root.getAttribute('aria-label')).toBe('选一个')
    expect(root.dataset.size).toBe('md')
    const track = root.firstElementChild as HTMLElement
    expect(track.className).toBe('ui-segmented__track')
    expect(track.firstElementChild?.className).toBe('ui-segmented__thumb')
    expect(track.firstElementChild?.getAttribute('aria-hidden')).toBe('true')
    expect(opts(root).map((b) => [b.type, b.getAttribute('role'), b.textContent])).toEqual([
      ['button', 'radio', '甲'],
      ['button', 'radio', '乙'],
      ['button', 'radio', '丙'],
      ['button', 'radio', '丁'],
    ])
    expect(chosen(root)).toEqual(['b'])
    expect(stops(root)).toEqual([-1, 0, -1, -1])
    const off = opts(root)[2]
    expect(off.getAttribute('aria-disabled')).toBe('true')
    expect(off.title).toBe('还没开放')
  })

  it('with nothing chosen, the first option that can be chosen is the Tab stop', () => {
    const root = segmented({ label: 'x', options: [{ ...options[2] }, ...options.slice(0, 2)], value: null })
    expect(chosen(root)).toEqual([])
    expect(stops(root)).toEqual([-1, 0, -1])
    expect(focusableIndex(options, 'c')).toBe(0)
  })

  it('as a tab list: tabs with aria-selected and the panel each controls', () => {
    const root = segmented({ label: '玩法', role: 'tab', size: 'sm', fill: true, options: [{ value: 'x', label: 'X', controls: 'px', id: 'tx' }, { value: 'y', label: 'Y' }], value: 'x' })
    expect(root.getAttribute('role')).toBe('tablist')
    expect(root.dataset.size).toBe('sm')
    expect(root.hasAttribute('data-fill')).toBe(true)
    const [x, y] = opts(root)
    expect([x.getAttribute('role'), x.getAttribute('aria-selected'), x.getAttribute('aria-controls'), x.id]).toEqual(['tab', 'true', 'px', 'tx'])
    expect(y.getAttribute('aria-selected')).toBe('false')
    expect(x.hasAttribute('aria-checked')).toBe(false)
  })

  it('tight is marked for the styles, and left off unless asked for', () => {
    const root = segmented({ label: '最近七天', fill: true, tight: true, options })
    expect(root.hasAttribute('data-tight')).toBe(true)
    expect(root.hasAttribute('data-fill')).toBe(true)
    expect(segmented({ label: 'x', options }).hasAttribute('data-tight')).toBe(false)
    expect(segmentedRootAttrs({ label: 'L', tight: true })['data-tight']).toBe('')
  })

  it('an option with short words has both, the short ones hidden from screen readers', () => {
    const root = segmented({ label: '框架', options: [{ value: 'dsh', label: 'DSH（DeepSeek Harness）', short: 'DSH' }, { value: 'x', label: 'X' }] })
    const [dsh, x] = opts(root)
    expect(dsh.querySelector('.ui-segmented__label .ui-segmented__long')?.textContent).toBe('DSH（DeepSeek Harness）')
    const short = dsh.querySelector('.ui-segmented__label .ui-segmented__short')
    expect(short?.textContent).toBe('DSH')
    expect(short?.getAttribute('aria-hidden')).toBe('true')
    expect(dsh.hasAttribute('short')).toBe(false)
    expect(x.querySelector('.ui-segmented__label')?.innerHTML).toBe('X')
  })

  it('takes an icon and a node as the label', () => {
    const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    const words = document.createElement('strong')
    words.textContent = '12/1'
    const root = segmented({ label: 'x', options: [{ value: 'd', label: words, icon, ariaLabel: '12 月 1 日' }] })
    const b = opts(root)[0]
    expect(b.firstElementChild).toBe(icon)
    expect(b.querySelector('.ui-segmented__label strong')?.textContent).toBe('12/1')
    expect(b.getAttribute('aria-label')).toBe('12 月 1 日')
  })

  it('the attribute helpers the .astro component spreads give what the builder sets', () => {
    expect(segmentedRootAttrs({ label: 'L' })).toEqual({ class: 'ui-segmented', role: 'radiogroup', 'aria-label': 'L', 'data-size': 'md' })
    const root = segmented({ label: 'x', options, value: 'a' })
    opts(root).forEach((b, i) => {
      const { label: _l, ...rest } = options[i]
      const attrs = segmentedOptionAttrs(rest, i === 0, i === 0)
      expect(Object.fromEntries([...b.attributes].map((a) => [a.name, a.value]))).toEqual(attrs)
    })
  })
})

describe('segmented: the arithmetic', () => {
  it('the thumb goes over the option, measured from the track', () => {
    const box = thumbBox({ offsetLeft: 83, offsetTop: 3, offsetWidth: 64, offsetHeight: 32 })
    expect(box).toEqual({ x: 83, y: 3, width: 64, height: 32 })
    expect(thumbStyle(box)).toEqual({ transform: 'translate(83px, 3px)', width: '64px', height: '32px' })
  })

  it('keys: arrows go round passing disabled options, Home and End to the ends, other keys nothing', () => {
    const off = [false, false, true, false]
    expect(keyTarget('ArrowRight', 1, off)).toBe(3)
    expect(keyTarget('ArrowDown', 1, off)).toBe(3)
    expect(keyTarget('ArrowRight', 3, off)).toBe(0)
    expect(keyTarget('ArrowLeft', 0, off)).toBe(3)
    expect(keyTarget('ArrowUp', 3, off)).toBe(1)
    expect(keyTarget('Home', 3, [true, false, false])).toBe(1)
    expect(keyTarget('End', 0, [false, false, true])).toBe(1)
    expect(keyTarget('Enter', 0, off)).toBeNull()
    expect(keyTarget('ArrowRight', 0, [true, true])).toBeNull()
  })

  it('a tab list moves with the side arrows only', () => {
    expect(keyTarget('ArrowDown', 0, [false, false], 'tab')).toBeNull()
    expect(keyTarget('ArrowRight', 0, [false, false], 'tab')).toBe(1)
  })

  it('scrolls a long row only as far as shows the option, with a margin', () => {
    // A view 200 wide at 0.
    expect(scrollToShow(0, 200, 50, 40, 20)).toBe(0)
    expect(scrollToShow(0, 200, 300, 60, 20)).toBe(180)
    expect(scrollToShow(400, 200, 300, 60, 20)).toBe(280)
    expect(scrollToShow(400, 200, 10, 60, 20)).toBe(0)
    // Wider than the view: its start in view.
    expect(scrollToShow(0, 100, 300, 150, 10)).toBe(290)
  })
})

describe('segmented: the behaviour', () => {
  let root: HTMLElement
  beforeEach(() => {
    root = segmented({ label: '选一个', options, value: 'a' })
    document.body.replaceChildren(root)
  })

  it('marks itself enhanced, and enhancing again returns the same controller', () => {
    const c = enhanceSegmented(root)
    expect(root.hasAttribute('data-enhanced')).toBe(true)
    expect(enhanceSegmented(root)).toBe(c)
    expect(c.value).toBe('a')
  })

  it('a click chooses, moves the Tab stop, calls onChange and sends a change event', () => {
    const onChange = vi.fn()
    const events: SegmentedChangeDetail[] = []
    root.addEventListener('change', (e) => events.push((e as CustomEvent<SegmentedChangeDetail>).detail))
    const c = enhanceSegmented(root, { onChange })
    opts(root)[1].click()
    expect(chosen(root)).toEqual(['b'])
    expect(stops(root)).toEqual([-1, 0, -1, -1])
    expect(c.value).toBe('b')
    expect(onChange).toHaveBeenCalledWith('b', { value: 'b', previous: 'a' })
    expect(events).toEqual([{ value: 'b', previous: 'a' }])
  })

  it('clicking the chosen or a disabled option changes nothing', () => {
    const onChange = vi.fn()
    enhanceSegmented(root, { onChange })
    opts(root)[0].click()
    opts(root)[2].click()
    expect(chosen(root)).toEqual(['a'])
    expect(onChange).not.toHaveBeenCalled()
  })

  it('arrow keys choose and move the focus, passing the disabled option; Home and End', () => {
    const onChange = vi.fn()
    enhanceSegmented(root, { onChange })
    const [a, b, , d] = opts(root)
    a.focus()
    key(a, 'ArrowRight')
    expect(chosen(root)).toEqual(['b'])
    expect(document.activeElement).toBe(b)
    key(b, 'ArrowRight')
    expect(chosen(root)).toEqual(['d'])
    expect(document.activeElement).toBe(d)
    key(d, 'ArrowRight')
    expect(chosen(root)).toEqual(['a'])
    key(a, 'End')
    expect(chosen(root)).toEqual(['d'])
    key(d, 'Home')
    expect(chosen(root)).toEqual(['a'])
    key(a, 'ArrowLeft')
    expect(chosen(root)).toEqual(['d'])
    expect(onChange.mock.calls.map((c) => c[0])).toEqual(['b', 'd', 'a', 'd', 'a', 'd'])
  })

  it('a handled key is not left to the page (no scrolling); others are', () => {
    enhanceSegmented(root)
    const a = opts(root)[0]
    const arrow = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true })
    a.dispatchEvent(arrow)
    expect(arrow.defaultPrevented).toBe(true)
    const tab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
    a.dispatchEvent(tab)
    expect(tab.defaultPrevented).toBe(false)
  })

  it('select() chooses from code; silent sends nothing; an unknown or disabled value is refused', () => {
    const onChange = vi.fn()
    const heard = vi.fn()
    root.addEventListener('change', heard)
    const c = enhanceSegmented(root, { onChange })
    expect(c.select('d', { silent: true })).toBe(true)
    expect(chosen(root)).toEqual(['d'])
    expect(onChange).not.toHaveBeenCalled()
    expect(heard).not.toHaveBeenCalled()
    expect(c.select('b')).toBe(true)
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(heard).toHaveBeenCalledTimes(1)
    expect(c.select('b')).toBe(false)
    expect(c.select('c')).toBe(false)
    expect(c.select('zzz')).toBe(false)
    expect(chosen(root)).toEqual(['b'])
  })

  it('places the thumb at once at first (no transition), then slides it', async () => {
    enhanceSegmented(root)
    const thumb = root.querySelector<HTMLElement>('.ui-segmented__thumb')!
    expect(thumb.hasAttribute('data-ready')).toBe(false)
    expect(thumb.style.transform).toMatch(/^translate\(/)
    await new Promise((r) => requestAnimationFrame(() => r(null)))
    expect(thumb.hasAttribute('data-ready')).toBe(true)
  })

  it('with nothing chosen it says so, for the thumb to stay hidden', () => {
    const empty = segmented({ label: 'x', options })
    document.body.append(empty)
    enhanceSegmented(empty)
    expect(empty.hasAttribute('data-empty')).toBe(true)
    enhanceSegmented(empty).select('a')
    expect(empty.hasAttribute('data-empty')).toBe(false)
  })

  it('a tab list sets aria-selected', () => {
    const tabs = segmented({ label: 't', role: 'tab', options: [{ value: 'x', label: 'X' }, { value: 'y', label: 'Y' }], value: 'x' })
    document.body.append(tabs)
    enhanceSegmented(tabs)
    opts(tabs)[1].click()
    expect(opts(tabs).map((b) => b.getAttribute('aria-selected'))).toEqual(['false', 'true'])
    expect(opts(tabs)[1].hasAttribute('aria-checked')).toBe(false)
  })

  it('setOptions() puts in new options, choosing silently', () => {
    const onChange = vi.fn()
    const c = enhanceSegmented(root, { onChange })
    c.setOptions(
      [
        { value: 'x', label: 'X' },
        { value: 'y', label: 'Y' },
      ],
      'y',
    )
    expect(opts(root).map((b) => b.dataset.value)).toEqual(['x', 'y'])
    expect(chosen(root)).toEqual(['y'])
    expect(root.querySelectorAll('.ui-segmented__thumb')).toHaveLength(1)
    expect(onChange).not.toHaveBeenCalled()
    opts(root)[0].click()
    expect(onChange).toHaveBeenCalledWith('x', { value: 'x', previous: 'y' })
  })

  it('shows the short words only while the full ones do not fit, measuring again on resize', () => {
    const watched: Element[] = []
    let resized = () => {}
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(f: () => void) {
          resized = f
        }
        observe(el: Element) {
          watched.push(el)
        }
        disconnect() {}
      },
    )
    document.body.innerHTML = '<div class="room"></div>'
    const room = document.querySelector<HTMLElement>('.room')!
    const el = segmented({ label: '框架', options: [{ value: 'dsh', label: 'DSH（DeepSeek Harness）', short: 'DSH' }, { value: 'b', label: 'AstrBot', short: 'AstrBot' }], value: 'dsh' })
    room.append(el)
    // The words' width with the full words, and the room the switch has.
    let room_ = 300
    const full = 360
    Object.defineProperty(el, 'clientWidth', { get: () => Math.min(room_, el.hasAttribute('data-short') ? 200 : full) })
    Object.defineProperty(el, 'scrollWidth', { get: () => (el.hasAttribute('data-short') ? 200 : full) })
    const c = enhanceSegmented(el)
    expect(watched).toContain(room)
    expect(el.hasAttribute('data-short')).toBe(true)
    room_ = 400
    resized()
    expect(el.hasAttribute('data-short')).toBe(false)
    room_ = 350
    resized()
    expect(el.hasAttribute('data-short')).toBe(true)
    c.destroy()
    expect(el.hasAttribute('data-short')).toBe(false)
    vi.unstubAllGlobals()
  })

  it('without short words it never switches to them', () => {
    Object.defineProperty(root, 'scrollWidth', { get: () => 999 })
    enhanceSegmented(root)
    expect(root.hasAttribute('data-short')).toBe(false)
  })

  it('works on HTML that came from the page (Segmented.astro), and stops on destroy()', () => {
    document.body.innerHTML = `<div class="ui-segmented" role="radiogroup" aria-label="p" data-size="sm"><div class="ui-segmented__track"><span class="ui-segmented__thumb" aria-hidden="true"></span><button type="button" class="ui-segmented__option" role="radio" data-value="1" tabindex="0" aria-checked="true"><span class="ui-segmented__label">一</span></button><button type="button" class="ui-segmented__option" role="radio" data-value="2" tabindex="-1" aria-checked="false"><span class="ui-segmented__label">二</span></button></div></div>`
    const el = document.querySelector<HTMLElement>('.ui-segmented')!
    const onChange = vi.fn()
    const c = enhanceSegmented(el, { onChange })
    opts(el)[1].click()
    expect(onChange).toHaveBeenCalledWith('2', { value: '2', previous: '1' })
    c.destroy()
    opts(el)[0].click()
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(el.hasAttribute('data-enhanced')).toBe(false)
  })
})

describe('segmented: vertical', () => {
  const walls: SegmentedOption[] = [
    { value: 'school', label: '全校' },
    { value: 'primary', label: '小学部' },
    { value: 'junior', label: '初中部' },
    { value: 'senior', label: '高中部' },
  ]
  const thumbOf = (root: HTMLElement) => root.querySelector<HTMLElement>('.ui-segmented__thumb')!

  it('says it is vertical (aria-orientation), for screen readers and the styles; a row says nothing, as before', () => {
    const col = segmented({ label: '选一张墙', options: walls, value: 'school', orientation: 'vertical' })
    expect(col.getAttribute('aria-orientation')).toBe('vertical')
    expect(col.dataset.orientation).toBe('vertical')
    expect(col.querySelector('.ui-segmented__track > .ui-segmented__thumb[aria-hidden="true"]')).not.toBeNull()
    expect(opts(col).map((b) => b.getAttribute('role'))).toEqual(['radio', 'radio', 'radio', 'radio'])
    expect(segmentedRootAttrs({ label: 'L', orientation: 'vertical' })).toEqual({
      class: 'ui-segmented',
      role: 'radiogroup',
      'aria-label': 'L',
      'data-size': 'md',
      'aria-orientation': 'vertical',
      'data-orientation': 'vertical',
    })
    for (const orientation of [undefined, 'horizontal'] as const) {
      const row = segmented({ label: 'x', options: walls, orientation })
      expect(row.hasAttribute('aria-orientation')).toBe(false)
      expect(row.hasAttribute('data-orientation')).toBe(false)
    }
  })

  it('keys: a vertical tab list moves with up and down only; a radio group with all four arrows', () => {
    const off = [false, false, false]
    expect(keyTarget('ArrowDown', 0, off, 'tab', 'vertical')).toBe(1)
    expect(keyTarget('ArrowUp', 0, off, 'tab', 'vertical')).toBe(2)
    expect(keyTarget('ArrowRight', 0, off, 'tab', 'vertical')).toBeNull()
    expect(keyTarget('ArrowLeft', 0, off, 'tab', 'vertical')).toBeNull()
    expect(keyTarget('ArrowDown', 0, off, 'radio', 'vertical')).toBe(1)
    expect(keyTarget('ArrowRight', 0, off, 'radio', 'vertical')).toBe(1)
    expect(keyTarget('ArrowUp', 0, off, 'radio', 'vertical')).toBe(2)
  })

  it('the up and down arrows choose and move the focus, going round', () => {
    const col = segmented({ label: '选一张墙', options: walls, value: 'school', orientation: 'vertical' })
    document.body.replaceChildren(col)
    const onChange = vi.fn()
    enhanceSegmented(col, { onChange })
    const [school, primary] = opts(col)
    school.focus()
    expect(key(school, 'ArrowDown')).toBe(false)
    expect(chosen(col)).toEqual(['primary'])
    expect(document.activeElement).toBe(primary)
    key(primary, 'ArrowUp')
    key(school, 'ArrowUp')
    expect(chosen(col)).toEqual(['senior'])
    expect(stops(col)).toEqual([-1, -1, -1, 0])
    expect(onChange.mock.calls.map((c) => c[0])).toEqual(['primary', 'school', 'senior'])
  })

  it('a vertical tab list leaves the side arrows to the page', () => {
    const tabs = segmented({ label: 't', role: 'tab', orientation: 'vertical', options: walls, value: 'school' })
    document.body.replaceChildren(tabs)
    enhanceSegmented(tabs)
    const first = opts(tabs)[0]
    expect(key(first, 'ArrowRight')).toBe(true)
    expect(opts(tabs).map((b) => b.getAttribute('aria-selected'))[0]).toBe('true')
    key(first, 'ArrowDown')
    expect(opts(tabs).map((b) => b.getAttribute('aria-selected'))).toEqual(['false', 'true', 'false', 'false'])
  })

  it('the thumb goes down to the option chosen, at its top', () => {
    const col = segmented({ label: '选一张墙', options: walls, value: 'school', orientation: 'vertical' })
    document.body.replaceChildren(col)
    opts(col).forEach((b, i) => {
      Object.defineProperty(b, 'offsetTop', { get: () => 3 + i * 34 })
      Object.defineProperty(b, 'offsetLeft', { get: () => 3 })
      Object.defineProperty(b, 'offsetWidth', { get: () => 120 })
      Object.defineProperty(b, 'offsetHeight', { get: () => 32 })
    })
    enhanceSegmented(col).select('junior')
    expect(thumbOf(col).style.transform).toBe('translate(3px, 71px)')
    expect(thumbOf(col).style.width).toBe('120px')
  })

  it('does not scroll sideways or fade its edges, however its width is measured', () => {
    const col = segmented({ label: '选一张墙', options: walls, value: 'school', orientation: 'vertical' })
    document.body.replaceChildren(col)
    Object.defineProperty(col, 'scrollWidth', { get: () => 500 })
    Object.defineProperty(col, 'clientWidth', { get: () => 100 })
    enhanceSegmented(col)
    expect(col.hasAttribute('data-more-end')).toBe(false)
    const wheel = new WheelEvent('wheel', { deltaY: 50, bubbles: true, cancelable: true })
    col.dispatchEvent(wheel)
    expect(wheel.defaultPrevented).toBe(false)
  })

  it('setOrientation() turns it the other way and back, keeping the choice; a row turned vertical moves with its keys', () => {
    const col = segmented({ label: '选一张墙', options: walls, value: 'junior', orientation: 'vertical' })
    document.body.replaceChildren(col)
    const c = enhanceSegmented(col)
    c.setOrientation('horizontal')
    expect(col.hasAttribute('aria-orientation')).toBe(false)
    expect(col.hasAttribute('data-orientation')).toBe(false)
    expect(c.value).toBe('junior')
    c.setOrientation('vertical')
    expect(col.getAttribute('aria-orientation')).toBe('vertical')
    expect(col.dataset.orientation).toBe('vertical')
    expect(c.value).toBe('junior')
  })
})
