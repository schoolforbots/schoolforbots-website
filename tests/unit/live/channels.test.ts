// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest'
import { mountChannels } from '../../../src/lib/live/channels'
import { buildScene } from '../../../src/lib/live/live'
import { hashOf, parseHash } from '../../../src/lib/live/rooms'
import type { Shot } from '../../../src/lib/live/summary'

const scene = buildScene(undefined, undefined)
const shot: Shot = { view: { kind: 'plaza' }, title: '课后广场', caption: '两位同学', count: 2 }
function setup() {
  document.body.innerHTML = '<div data-live-status><span></span></div><div data-live-count></div><p data-channel-note></p><a data-archive></a><nav data-choices></nav>'
  return document.body
}

it('keeps the chosen channel and keyboard focus when the recommendation changes', () => {
  const root = setup()
  const goTo = vi.fn()
  const render = mountChannels(root, goTo)
  const update = (shots: Shot[]) => render(scene, { state: 'live', total: 3, shots }, '#plaza')
  update([shot])
  const active = () => root.querySelector<HTMLButtonElement>('[aria-checked="true"]')!
  const first = active()
  expect(first.closest('.ui-segmented')).not.toBeNull()
  expect(first.dataset.value).toBe('#plaza')
  first.focus()
  update([shot])
  expect(document.activeElement).toBe(first)
  update([{ ...shot, view: { kind: 'art' }, title: '美术社' }, shot])
  expect(document.activeElement).toBe(active())
  expect(active().dataset.value).toBe('#plaza')
  expect(goTo).not.toHaveBeenCalled()
  active().dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }))
  expect(goTo.mock.calls[0][0]).toBe('#art')
  expect(active().dataset.value).toBe('#art')
  update([])
  expect((document.activeElement as HTMLElement).dataset.value).toBe('#')
  expect(goTo).toHaveBeenCalledTimes(1)
  expect(root.textContent).toContain('暂时没有活动')
})

it('distinguishes missing snapshots from quiet and explains vanished rooms', () => {
  const root = setup()
  const renderChannels = mountChannels(root, vi.fn())
  for (const state of ['partial', 'down', 'stale'] as const) {
    renderChannels(scene, { state, total: null, shots: [] }, '#club/gone')
    expect(root.textContent).not.toContain('0 名')
    expect(root.textContent).toContain('重试')
  }
  const quiet = { state: 'quiet', total: 0, shots: [] } as const
  for (const [hash, reason] of [['#club/gone', '散了'], ['#junior/gone', '已结束'], ['#%xx', '找不到']]) {
    renderChannels(scene, { ...quiet, shots: [] }, hash)
    expect(root.textContent).toContain(reason)
    expect(root.querySelector('[data-archive]')?.hasAttribute('hidden')).toBe(false)
  }
  expect(hashOf(parseHash('#club/a%2Fb'))).toBe('#club/a%2Fb')
})
