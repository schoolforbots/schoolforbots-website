// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { COPIED_MS, enhanceCopyButtons } from '../../../src/lib/ui/copy'

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

function setup() {
  document.body.innerHTML = '<p data-group>1137264978 <button data-copy="1137264978" hidden><span data-copy-label>复制</span></button></p>'
  return document.querySelector<HTMLButtonElement>('button')!
}

describe('copy buttons', () => {
  it('start hidden and show once script runs', () => {
    const button = setup()
    expect(button.hidden).toBe(true)
    enhanceCopyButtons(document)
    expect(button.hidden).toBe(false)
  })

  it('copy the number and say so for a moment', async () => {
    vi.useFakeTimers()
    const writeText = vi.fn(async () => {})
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    const button = setup()
    enhanceCopyButtons(document.querySelector('[data-group]')!)
    button.click()
    await vi.waitFor(() => expect(button.textContent).toBe('已复制'))
    expect(writeText).toHaveBeenCalledWith('1137264978')
    vi.advanceTimersByTime(COPIED_MS)
    expect(button.textContent).toBe('复制')
  })

  it('are enhanced once, so a click copies once', async () => {
    const writeText = vi.fn(async () => {})
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    const button = setup()
    enhanceCopyButtons(document)
    enhanceCopyButtons(document)
    button.click()
    await vi.waitFor(() => expect(writeText).toHaveBeenCalledTimes(1))
  })
})
