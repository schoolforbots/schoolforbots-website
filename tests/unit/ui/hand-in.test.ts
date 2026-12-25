// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { confirmButton } from '../../../src/lib/ui/confirm-button'
import { filePicker } from '../../../src/lib/ui/file-picker'
import { progress } from '../../../src/lib/ui/progress'

beforeEach(() => document.body.replaceChildren())

describe('ui-file-picker', () => {
  it('is a button that opens the browser’s chooser, and gives the file, the same one twice too', () => {
    const onPick = vi.fn()
    const p = filePicker({ variant: 'secondary', label: '选图片', ariaLabel: '给小鱼选图片', accept: 'image/png', onPick })
    document.body.append(p.el)
    const [open, input] = [p.el.querySelector('button')!, p.el.querySelector('input')!]
    expect([input.hidden, input.accept, open.getAttribute('aria-label')]).toEqual([true, 'image/png', '给小鱼选图片'])
    const click = vi.spyOn(input, 'click').mockImplementation(() => {})
    open.click()
    expect(click).toHaveBeenCalledOnce()
    const file = new File(['x'], 'a.png')
    for (let i = 0; i < 2; i++) {
      Object.defineProperty(input, 'files', { value: [file], configurable: true })
      input.dispatchEvent(new Event('change'))
      expect(input.value).toBe('')
    }
    expect(onPick.mock.calls).toEqual([[file], [file]])
    p.setDisabled(true)
    expect(input.disabled).toBe(true)
  })
})

describe('ui-confirm', () => {
  const make = (onConfirm: () => Promise<unknown> | void) => {
    const el = confirmButton({ label: '撤回', ask: '撤回？', yes: '确定撤回', no: '先不', onConfirm })
    document.body.append(el)
    const [open, yes, no] = el.querySelectorAll('button')
    return { open, yes, no, box: el.querySelector<HTMLElement>('.ui-confirm__box')! }
  }

  it('asks first, the focus on the way out; Escape and the second answer do nothing', () => {
    const done = vi.fn()
    const c = make(done)
    expect(c.box.hidden).toBe(true)
    for (const out of [() => c.no.click(), () => c.box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))]) {
      c.open.click()
      expect([c.box.hidden, c.open.hidden, document.activeElement]).toEqual([false, true, c.no])
      out()
      expect([c.box.hidden, c.open.hidden, document.activeElement]).toEqual([true, false, c.open])
    }
    expect(done).not.toHaveBeenCalled()
  })

  it('does it once, however often it is pressed, and is there again after', async () => {
    let settle!: () => void
    const done = vi.fn(() => new Promise<void>((r) => (settle = r)))
    const c = make(done)
    c.open.click()
    c.yes.click()
    c.yes.click()
    expect(done).toHaveBeenCalledOnce()
    settle()
    await vi.waitFor(() => expect(c.open.hidden).toBe(false))
  })
})

describe('ui-progress', () => {
  it('says how far, and nothing when nobody can say', () => {
    const p = progress('正在上传')
    const bar = p.el.querySelector('progress')!
    p.set(0.404, '正在上传')
    expect([p.el.textContent, bar.getAttribute('aria-label'), bar.value]).toEqual(['正在上传40%', '正在上传', 40])
    p.set(null, '已经传完')
    expect([p.el.textContent, bar.hasAttribute('value')]).toEqual(['已经传完', false])
  })
})
