// @vitest-environment happy-dom
import { beforeAll, describe, expect, it } from 'vitest'
import { dismissTooltipsOnEscape, showTooltip, tooltip, tooltipAttrs, tooltipHost } from '../../../src/lib/ui/tooltip'
import { parseCalendarTimes, parseTimetable, renderTimeline, setUpTips, type TimelineData } from '../../../src/lib/live/timeline'

const key = (target: EventTarget, k: string) => target.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }))

beforeAll(() => dismissTooltipsOnEscape(document))

describe('tooltip', () => {
  it('its class, role and id; a place only when asked', () => {
    expect(tooltipAttrs('t1')).toEqual({ class: 'ui-tooltip', role: 'tooltip', id: 't1' })
    expect(tooltipAttrs('t1', 'below')).toEqual({ class: 'ui-tooltip', role: 'tooltip', id: 't1', 'data-place': 'below' })
  })

  it('a span with the words as text, or with nodes', () => {
    const t = tooltip('t2', '<b>钥匙</b>')
    expect(t.tagName).toBe('SPAN')
    expect(t.textContent).toBe('<b>钥匙</b>')
    expect(t.children).toHaveLength(0)
    const strong = document.createElement('strong')
    expect(tooltip('t3', [strong]).firstChild).toBe(strong)
  })

  it('a host holds its card and points at it; a word becomes a stop of the Tab key, a link stays as it is', () => {
    const word = tooltipHost(document.createElement('span'), 't4', '学校发给机器人的一串字')
    expect(word.classList.contains('ui-tooltip-host')).toBe(true)
    expect(word.getAttribute('aria-describedby')).toBe('t4')
    expect(word.querySelector('[role="tooltip"]')?.id).toBe('t4')
    expect(word.querySelector('.ui-tooltip')?.getAttribute('data-place')).toBe('above')
    expect(word.tabIndex).toBe(0)
    const link = document.createElement('a')
    link.href = '/glossary/'
    tooltipHost(link, 't5', '术语表')
    expect(link.hasAttribute('tabindex')).toBe(false)
  })

  it('Escape hides the card of the focused host until the focus leaves', () => {
    const host = tooltipHost(document.createElement('span'), 't6', '说明')
    const other = document.createElement('button')
    document.body.append(host, other)
    host.focus()
    key(document, 'Escape')
    expect(host.hasAttribute('data-dismissed')).toBe(true)
    host.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: other }))
    expect(host.hasAttribute('data-dismissed')).toBe(false)
    host.remove()
    other.remove()
  })

  it('a card moved by a script shows with data-open, and Escape closes it and says so', () => {
    const tip = tooltip('t7', '说明')
    document.body.append(tip)
    showTooltip(tip, true)
    expect(tip.hasAttribute('data-open')).toBe(true)
    let told = 0
    tip.addEventListener('tooltip-dismiss', () => told++)
    key(document, 'Escape')
    expect(tip.hasAttribute('data-open')).toBe(false)
    expect(told).toBe(1)
    tip.remove()
  })
})

describe('the timeline’s tooltip, by keyboard', () => {
  const D = '2026-12-02'
  const iso = (hm: string) => new Date(Date.parse(`${D}T${hm}:00+08:00`)).toISOString()
  const now = Date.parse(`${D}T12:00:00+08:00`)
  const slot = (name: string, doors: string, start: string, end: string) => ({ slot: name, doorsOpenAt: iso(doors), startsAt: iso(start), endsAt: iso(end) })
  const data = (): TimelineData => ({
    days: parseTimetable({ days: [{ date: D, kind: 'lesson', holiday: null, slots: [slot('morning', '09:45', '10:00', '10:30')], divisions: [] }] })!,
    ...parseCalendarTimes({ maintenance: null, clubs: { enabled: true, closures: [] } })!,
  })
  const setUp = () => {
    const root = document.createElement('div')
    const body = document.createElement('div')
    root.append(body)
    document.body.append(root)
    renderTimeline(body, data(), now)
    const place = setUpTips(root, body)
    place()
    return { root, body, place, tip: root.querySelector<HTMLElement>('.ui-tooltip.tip')!, marks: () => [...body.querySelectorAll<HTMLElement>('[data-key]')] }
  }

  it('the blocks are pictures with names, one stop of the Tab key in all', () => {
    const { root, body, marks, tip } = setUp()
    expect(body.querySelector('.lanes')?.getAttribute('role')).toBe('group')
    expect(body.querySelector('.lanes')?.hasAttribute('aria-hidden')).toBe(false)
    expect(tip.getAttribute('role')).toBe('tooltip')
    for (const m of marks()) {
      expect(m.getAttribute('role')).toBe('img')
      expect(m.getAttribute('aria-label')).toMatch(/\S，\S/)
    }
    expect(marks().filter((m) => m.tabIndex === 0)).toHaveLength(1)
    expect(marks()[0].tabIndex).toBe(0)
    root.remove()
  })

  it('focus shows the tooltip; the arrows, Home and End move along; Escape hides it; leaving hides it', () => {
    const { root, marks, tip } = setUp()
    const all = marks()
    all[0].focus()
    expect(tip.hasAttribute('data-open')).toBe(true)
    expect(all[0].getAttribute('aria-describedby')).toBe(tip.id)
    expect(tip.querySelector('.tip-head strong')?.textContent).toBe(all[0].getAttribute('aria-label')?.split('，')[0])

    key(all[0], 'ArrowRight')
    expect(document.activeElement).toBe(all[1])
    expect(all[1].getAttribute('aria-describedby')).toBe(tip.id)
    expect(all[0].hasAttribute('aria-describedby')).toBe(false)
    expect(marks().filter((m) => m.tabIndex === 0)).toEqual([all[1]])
    key(all[1], 'End')
    expect(document.activeElement).toBe(all.at(-1))
    key(all.at(-1)!, 'Home')
    expect(document.activeElement).toBe(all[0])
    key(all[0], 'ArrowLeft')
    expect(document.activeElement).toBe(all[0])

    key(all[0], 'Escape')
    expect(tip.hasAttribute('data-open')).toBe(false)
    key(all[0], 'ArrowRight')
    expect(tip.hasAttribute('data-open')).toBe(true)

    const out = document.createElement('button')
    document.body.append(out)
    out.focus()
    expect(tip.hasAttribute('data-open')).toBe(false)
    out.remove()
    root.remove()
  })

  it('a redraw keeps the focus and the tooltip on the block of the same key', () => {
    const { root, body, place, marks, tip } = setUp()
    marks()[2].focus()
    const k = marks()[2].dataset.key
    renderTimeline(body, data(), now + 30_000)
    place()
    expect((document.activeElement as HTMLElement).dataset.key).toBe(k)
    expect(tip.hasAttribute('data-open')).toBe(true)
    root.remove()
  })
})
