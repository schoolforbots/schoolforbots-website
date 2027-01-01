// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { MusicNow } from '../../../src/lib/music/music'

const press = vi.fn()
let changed: (now: MusicNow) => void
let first: MusicNow
vi.mock('../../../src/lib/music/music', () => ({
  campusMusic: (options: { changed: typeof changed }) => {
    changed = options.changed
    changed(first)
    return { press, tour: vi.fn(), dispose: vi.fn() }
  },
}))
const { mountMusic } = await import('../../../src/lib/music/music-mount')

const button = () => document.querySelector<HTMLElement>('[data-music-button]')!
const line = () => document.querySelector('[data-music-line]')!.textContent
beforeEach(() => {
  first = { state: 'off', piece: null, failed: false }
  document.body.innerHTML = '<button data-music-button><span data-music-words></span></button><p data-music-line></p>'
  // As in MusicButton.astro, where it is an attribute.
  button().onclick = () => button().toggleAttribute('data-pressed')
})
afterEach(() => press.mockClear())

it('says each state in the name, the words and the line', () => {
  mountMusic()
  const say = (now: Partial<MusicNow>) => {
    changed({ state: 'off', piece: 'night', failed: false, ...now })
    return [button().dataset.state, button().getAttribute('aria-label'), button().getAttribute('aria-pressed'), button().textContent, line()]
  }
  expect(say({})).toEqual(['off', '背景音乐：关', 'false', '音乐：关', '背景音乐关着'])
  expect(say({ state: 'opening' })).toEqual(['opening', '背景音乐：正在打开', 'false', '正在打开', '音乐正在打开'])
  expect(say({ state: 'on' })).toEqual(['on', '背景音乐：开', 'true', '音乐：开', '正在放 Gymnopedie No. 1'])
  expect(say({ state: 'refused' })).toEqual(['refused', '背景音乐：需要再点一下', 'false', '再点一下', '声音被拦住了，请再点一下。'])
  expect(say({ failed: true })).toEqual(['off', '背景音乐：关', 'false', '音乐：关', '音乐暂时放不了，可以再点。'])
})

it('answers a press that came before its script, once', () => {
  button().click()
  mountMusic()
  expect(press).toHaveBeenCalledTimes(1)
  button().click()
  expect(press).toHaveBeenCalledTimes(2)
})
it('two early presses are none', () => {
  button().click()
  button().click()
  mountMusic()
  expect(press).not.toHaveBeenCalled()
})
it('an early press does not turn off what goes on from the last page', () => {
  first = { state: 'opening', piece: 'day', failed: false }
  button().click()
  mountMusic()
  expect(press).not.toHaveBeenCalled()
})
