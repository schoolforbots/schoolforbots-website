// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest'
import { bindScrubber } from '../../../src/lib/ui/replay-scrubber'

function fixture() {
  const input = document.createElement('input')
  input.type = 'range'
  input.max = '10000'
  const freeze = vi.fn()
  const seek = vi.fn()
  const life = new AbortController()
  const show = bindScrubber(input, freeze, seek, life.signal)
  show(500)
  input.setPointerCapture = vi.fn()
  input.hasPointerCapture = () => true
  input.releasePointerCapture = vi.fn()
  const pointer = (type: string) =>
    input.dispatchEvent(new PointerEvent(type, { pointerId: 1, isPrimary: true, button: 0 }))
  return { input, show, seek, freeze, life, pointer }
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
it('returns to the initial position on cancellation and detaches on disposal', () => {
  const { input, seek, life, pointer } = fixture()
  pointer('pointerdown')
  input.value = '7000'
  pointer('pointercancel')
  expect(seek).toHaveBeenCalledWith(500)
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))
  expect(seek).toHaveBeenLastCalledWith(600)
  life.abort()
  input.dispatchEvent(new Event('input'))
  expect(seek).toHaveBeenCalledTimes(2)
})
