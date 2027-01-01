// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { choices, type ChoicesOptions } from '../../../src/lib/ui/choices'
import { textField } from '../../../src/lib/ui/text-field'

const base: ChoicesOptions = { name: 'q', title: '选哪个', choices: [{ value: 'a', label: '甲' }, { value: 'b', label: '乙' }, { value: 'none', label: '都没有', exclusive: true }] }
const make = (o: Partial<ChoicesOptions> = {}) => {
  const c = choices({ ...base, ...o })
  document.body.replaceChildren(c.el)
  return c
}
const input = (value: string) => document.querySelector<HTMLInputElement>(`input[value="${value}"]`)!
const errorOf = (el: Element) => el.getAttribute('aria-describedby')!.split(' ').map((id) => document.getElementById(id)!).find((p) => p.getAttribute('role') === 'alert')!

beforeEach(() => document.body.replaceChildren())

describe('ui-choices', () => {
  it('is the browser’s own controls, the question their legend', () => {
    const c = make({ number: 2, note: '选填', hint: '想一想' })
    expect(c.el.tagName).toBe('FIELDSET')
    expect(c.el.querySelector('legend')!.textContent).toBe('2 选哪个 选填')
    expect([...c.el.querySelectorAll('input')].map((i) => [i.type, i.name, i.closest('label')!.textContent])).toEqual([['radio', 'q', '甲'], ['radio', 'q', '乙'], ['radio', 'q', '都没有']])
    expect(document.getElementById(c.el.getAttribute('aria-describedby')!.split(' ')[0])!.textContent).toBe('想一想')
  })

  it('an option that goes with no other unticks them, and is unticked by them', () => {
    const c = make({ multiple: true })
    input('b').click()
    input('a').click()
    expect(c.values()).toEqual(['a', 'b'])
    input('none').click()
    expect(c.values()).toEqual(['none'])
    input('b').click()
    expect(c.values()).toEqual(['b'])
  })

  it('can go back to nothing chosen, the focus with it', () => {
    const onChange = vi.fn()
    const c = make({ clearLabel: '清除', onChange })
    const clear = c.el.querySelector('button')!
    expect(clear.hidden).toBe(true)
    expect(clear.getAttribute('aria-label')).toBe('清除：选哪个')
    c.select(['b'])
    expect(onChange).not.toHaveBeenCalled()
    expect(clear.hidden).toBe(false)
    clear.click()
    expect(c.values()).toEqual([])
    expect(clear.hidden).toBe(true)
    expect(document.activeElement).toBe(input('a'))
    expect(onChange).toHaveBeenCalledTimes(1)
  })

  it('says what is wrong, and takes it back', () => {
    const c = make()
    c.setError('选一个')
    expect(errorOf(c.el).textContent).toBe('选一个')
    expect(input('a').getAttribute('aria-invalid')).toBe('true')
    c.setError(null)
    expect(errorOf(c.el).textContent).toBe('')
    expect(input('a').hasAttribute('aria-invalid')).toBe(false)
  })

  it('locked, shows what was chosen and takes no more', () => {
    const c = make({ clearLabel: '清除' })
    c.select(['b'])
    c.lock()
    expect(c.values()).toEqual(['b'])
    expect([...c.el.querySelectorAll('input')].every((i) => i.disabled)).toBe(true)
    expect(c.el.querySelector('button')!.hidden).toBe(true)
  })

  it('puts words from the school in as text', () => {
    const c = make({ title: '<img src=x>', choices: [{ value: 'a', label: '<b>甲</b>' }] })
    expect(c.el.querySelector('img, b')).toBeNull()
  })
})

describe('ui-text-field', () => {
  const field = (onInput = vi.fn()) => {
    const f = textField({ name: 't', title: '写几句', hint: '随便写', count: (text) => ({ words: `${text.length} 字`, over: text.length > 3 }), onInput })
    document.body.replaceChildren(f.el)
    return { f, box: f.el.querySelector('textarea')!, count: f.el.querySelector('.ui-text-field__count')!, onInput }
  }

  it('is labelled, counts as it is written, and cuts nothing short', () => {
    const { f, box, count, onInput } = field()
    expect(f.el.querySelector('label')!.htmlFor).toBe(box.id)
    expect(box.hasAttribute('maxlength')).toBe(false)
    expect(count.textContent).toBe('0 字')
    box.value = '一二三四'
    box.dispatchEvent(new Event('input'))
    expect(count.textContent).toBe('4 字')
    expect(count.hasAttribute('data-over')).toBe(true)
    expect(onInput).toHaveBeenCalledTimes(1)
    f.setValue('一')
    expect(count.hasAttribute('data-over')).toBe(false)
    expect(f.value()).toBe('一')
  })

  it('says what is wrong, and locked can still be read and copied', () => {
    const { f, box } = field()
    f.setError('太长')
    expect(errorOf(box).textContent).toBe('太长')
    expect(box.getAttribute('aria-invalid')).toBe('true')
    f.lock()
    expect([box.readOnly, box.disabled]).toEqual([true, false])
  })
})
