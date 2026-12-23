// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mountPopovers } from '../../../src/lib/ui/popover'

const get = (selector: string) => document.querySelector<HTMLElement>(selector)!
const opener = () => get('[aria-controls="p"]')
const open = () => get('.ui-popover-host').hasAttribute('data-open') && opener().getAttribute('aria-expanded') === 'true'
const escape = (target: Element) => target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
const pageKeys = vi.fn()
let life: AbortController

beforeEach(() => {
  life = new AbortController()
  document.body.innerHTML = `<button id="before">前</button>
    <div class="ui-popover-host"><button aria-expanded="false" aria-controls="p">署名</button><div class="ui-popover" id="p"><a href="#x">授权</a></div></div>
    <button id="after">后</button>`
  mountPopovers(document, life.signal)
  document.addEventListener('keydown', pageKeys, { signal: life.signal })
})
afterEach(() => {
  life.abort()
  pageKeys.mockClear()
})

describe('popover', () => {
  it('opens and closes with its button', () => {
    expect(open()).toBe(false)
    opener().click()
    expect(open()).toBe(true)
    opener().click()
    expect(open()).toBe(false)
  })

  it('stays open for what is inside it, and closes with a press elsewhere, which still counts there', () => {
    const pressed = vi.fn()
    get('#after').addEventListener('click', pressed)
    opener().click()
    get('#p a').click()
    expect(open()).toBe(true)
    get('#after').click()
    expect(open()).toBe(false)
    expect(pressed).toHaveBeenCalledOnce()
  })

  it('keeps its Escape from the page and gives the focus back; a closed one leaves the key alone', () => {
    opener().click()
    get('#p a').focus()
    escape(get('#p a'))
    expect(open()).toBe(false)
    expect(document.activeElement).toBe(opener())
    expect(pageKeys).not.toHaveBeenCalled()
    escape(opener())
    expect(pageKeys).toHaveBeenCalledOnce()
  })

  it('does not take the focus from another control', () => {
    opener().click()
    get('#after').focus()
    escape(get('#after'))
    expect(open()).toBe(false)
    expect(document.activeElement).toBe(get('#after'))
  })

  it('stays clear of the top bar the page declares, also when the page is scrolled', () => {
    const host = get('.ui-popover-host')
    let top = 500
    host.getBoundingClientRect = () => ({ top, bottom: top + 44, right: 380 }) as DOMRect
    Object.defineProperty(get('#p'), 'offsetHeight', { value: 400 })
    vi.stubGlobal('innerHeight', 720)
    opener().click()
    expect(host.dataset.side).toBe('above')
    expect(get('#p').style.maxHeight).toBe('484px')
    document.documentElement.style.scrollPaddingTop = '88px'
    top = 450
    window.dispatchEvent(new Event('scroll'))
    expect(get('#p').style.maxHeight).toBe('354px')
    top = 200
    window.dispatchEvent(new Event('scroll'))
    expect(host.dataset.side).toBe('below')
    expect(get('#p').style.maxHeight).toBe('460px')
    document.documentElement.style.scrollPaddingTop = ''
    vi.unstubAllGlobals()
  })

  it('closes when the keyboard walks out of it, not within it', () => {
    opener().focus()
    opener().click()
    const leave = (to: Element) => document.activeElement!.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: to }))
    leave(get('#p a'))
    expect(open()).toBe(true)
    leave(get('#after'))
    expect(open()).toBe(false)
  })
})
