// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest'
import { bindScrubber } from '../../../src/lib/ui/replay-scrubber'

afterEach(() => vi.useRealTimers())

function fixture() {
  vi.useFakeTimers()
  const input = document.createElement('input')
  input.type = 'range'
  input.max = '10000'
  const freeze = vi.fn()
  const seek = vi.fn()
  const life = new AbortController()
  const { show, release } = bindScrubber(input, freeze, seek, life.signal)
  show(500)
  input.setPointerCapture = vi.fn()
  input.hasPointerCapture = () => true
  input.releasePointerCapture = vi.fn()
  const pointer = (type: string) =>
    input.dispatchEvent(new PointerEvent(type, { pointerId: 1, isPrimary: true, button: 0 }))
  const key = (type: string, key: string) => document.dispatchEvent(new KeyboardEvent(type, { key }))
  const press = (key: string, init = {}) =>
    input.dispatchEvent(new KeyboardEvent('keydown', { key, cancelable: true, ...init }))
  return { input, show, release, seek, freeze, life, pointer, key, press }
}

it('previews a captured gesture and seeks only on release', () => {
  const { input, show, seek, freeze, pointer } = fixture()
  pointer('pointerdown')
  expect(freeze).toHaveBeenCalledOnce()
  input.value = '7000'
  input.dispatchEvent(new Event('input'))
  show(600)
  expect(input.value).toBe('7000')
  expect(seek).not.toHaveBeenCalled()
  pointer('pointerup')
  expect(input.releasePointerCapture).toHaveBeenCalledWith(1)
  expect(seek).toHaveBeenCalledExactlyOnceWith(7000)
})
it('returns to the initial position on cancellation', () => {
  const { input, seek, pointer } = fixture()
  pointer('pointerdown')
  input.value = '7000'
  pointer('pointercancel')
  expect(seek).toHaveBeenCalledWith(500)
})
it('freezes once while keys are held and seeks once, a moment after the last is let go', () => {
  const { input, show, seek, freeze, press, key } = fixture()
  for (let i = 0; i < 40; i++) press('ArrowRight')
  show(600)
  expect(input.value).toBe('4500')
  vi.advanceTimersByTime(3000)
  expect(seek).not.toHaveBeenCalled()
  key('keyup', 'ArrowRight')
  vi.advanceTimersByTime(150)
  press('ArrowLeft')
  key('keyup', 'ArrowLeft')
  vi.advanceTimersByTime(150)
  expect(seek).not.toHaveBeenCalled()
  vi.advanceTimersByTime(50)
  expect(seek).toHaveBeenCalledExactlyOnceWith(4400)
  expect(freeze).toHaveBeenCalledOnce()
  show(4450)
  expect(input.value).toBe('4450')
})
it('waits the same way for keys the browser handles, and takes a lost focus for a release', () => {
  const { input, seek, press } = fixture()
  press('End')
  input.value = '10000'
  input.dispatchEvent(new Event('input'))
  expect(seek).not.toHaveBeenCalled()
  input.dispatchEvent(new Event('blur'))
  vi.advanceTimersByTime(200)
  expect(seek).toHaveBeenCalledExactlyOnceWith(10_000)
})
it('leaves shortcuts to the browser, and seeks at once when no key was involved', () => {
  const { input, seek, freeze, press } = fixture()
  expect(press('ArrowLeft', { altKey: true })).toBe(true)
  expect(freeze).not.toHaveBeenCalled()
  input.value = '7000'
  input.dispatchEvent(new Event('input'))
  expect(seek).toHaveBeenCalledExactlyOnceWith(7000)
})
it.each(['release', 'abort'])('forgets unsettled keys (%s)', (how) => {
  const { seek, press, key, release, life } = fixture()
  press('ArrowRight')
  key('keyup', 'ArrowRight')
  if (how === 'release') release()
  else life.abort()
  expect(vi.getTimerCount()).toBe(0)
  vi.advanceTimersByTime(1000)
  expect(seek).not.toHaveBeenCalled()
})
