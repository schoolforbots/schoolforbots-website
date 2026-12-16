// @vitest-environment happy-dom
import { expect, it } from 'vitest'
import { renderChannels } from '../../../src/lib/live/channels'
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
  const update = (shots: Shot[]) => renderChannels(root, scene, { state: 'live', total: 3, shots }, '#plaza')
  update([shot])
  const link = root.querySelector<HTMLAnchorElement>('[aria-current]')!
  link.focus()
  update([{ ...shot, view: { kind: 'art' }, title: '美术社' }, shot])
  expect(document.activeElement).toBe(link)
  expect(link.getAttribute('href')).toBe('#plaza')
  update([])
  expect(document.activeElement?.getAttribute('href')).toBe('#')
  expect(root.textContent).toContain('暂时没有活动')
})

it('distinguishes missing snapshots from quiet and explains vanished rooms', () => {
  const root = setup()
  for (const state of ['partial', 'down', 'stale'] as const) {
    renderChannels(root, scene, { state, total: null, shots: [] }, '#club/gone')
    expect(root.textContent).not.toContain('0 名')
    expect(root.textContent).toContain('重试')
  }
  const quiet = { state: 'quiet', total: 0, shots: [] } as const
  for (const [hash, reason] of [['#club/gone', '散了'], ['#junior/gone', '已结束'], ['#%xx', '找不到']]) {
    renderChannels(root, scene, { ...quiet, shots: [] }, hash)
    expect(root.textContent).toContain(reason)
    expect(root.querySelector('[data-archive]')?.hasAttribute('hidden')).toBe(false)
  }
  expect(hashOf(parseHash('#club/a%2Fb'))).toBe('#club/a%2Fb')
})
