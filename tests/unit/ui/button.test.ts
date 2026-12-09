// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { button, buttonAttrs, LOAD_MORE_LOOK, setButtonBusy, setButtonDisabled, setButtonLabel } from '../../../src/lib/ui/button'

const icon = () => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('aria-hidden', 'true')
  return svg
}

describe('button: the attributes', () => {
  it('one class, the variant and the size, secondary and md unless given', () => {
    expect(buttonAttrs()).toEqual({ class: 'ui-button', 'data-variant': 'secondary', 'data-size': 'md' })
    expect(buttonAttrs({ variant: 'ghost', size: 'sm', pill: true, iconOnly: true, className: 'zoom' })).toEqual({
      class: 'ui-button zoom',
      'data-variant': 'ghost',
      'data-size': 'sm',
      'data-pill': '',
      'data-icon-only': '',
    })
  })
})

describe('button: load more', () => {
  it('every "load more" is a secondary button of the usual size, not a pill', () => {
    expect(buttonAttrs(LOAD_MORE_LOOK)).toEqual({ class: 'ui-button', 'data-variant': 'secondary', 'data-size': 'md' })
  })
})

describe('button: the HTML', () => {
  it('a button of type button, the words in their own span', () => {
    const b = button({ label: '更早写完的诗', variant: 'quiet' })
    expect(b.tagName).toBe('BUTTON')
    expect(b.getAttribute('type')).toBe('button')
    expect(b.className).toBe('ui-button')
    expect(b.dataset.variant).toBe('quiet')
    expect(b.querySelector('.ui-button__label')?.textContent).toBe('更早写完的诗')
  })

  it('a submit button', () => {
    expect(button({ label: '登录', type: 'submit' }).getAttribute('type')).toBe('submit')
  })

  it('a link when there is an address, with no type', () => {
    const a = button({ label: '去留言墙看全部', href: '/wall/', variant: 'strong' })
    expect(a.tagName).toBe('A')
    expect(a.getAttribute('href')).toBe('/wall/')
    expect(a.hasAttribute('type')).toBe(false)
  })

  it('icons before and after the words, in that order', () => {
    const b = button({ label: '看怎么报名', icon: icon(), iconEnd: icon() })
    expect([...b.children].map((c) => c.tagName.toLowerCase())).toEqual(['svg', 'span', 'svg'])
  })

  it('an icon-only button has no words, and its name for screen readers', () => {
    const b = button({ icon: icon(), iconOnly: true, ariaLabel: '放大', variant: 'ghost' })
    expect(b.querySelector('.ui-button__label')).toBeNull()
    expect(b.getAttribute('aria-label')).toBe('放大')
    expect(b.hasAttribute('data-icon-only')).toBe(true)
  })
})

describe('button: changing it', () => {
  it('new words keep the icons where they are', () => {
    const b = button({ label: '重新发送', icon: icon(), iconEnd: icon() })
    setButtonLabel(b, '60 秒后可以重新发送')
    expect(b.querySelector('.ui-button__label')?.textContent).toBe('60 秒后可以重新发送')
    expect([...b.children].map((c) => c.tagName.toLowerCase())).toEqual(['svg', 'span', 'svg'])
  })

  it('words given to a button that had none go between its icons', () => {
    const b = button({ icon: icon(), iconEnd: icon() })
    setButtonLabel(b, '返回')
    expect([...b.children].map((c) => c.tagName.toLowerCase())).toEqual(['svg', 'span', 'svg'])
  })

  it('a button not usable is disabled, with why on hover', () => {
    const b = button({ label: '点赞', disabled: true, disabledReason: '过了点赞的日子' }) as HTMLButtonElement
    expect(b.disabled).toBe(true)
    expect(b.title).toBe('过了点赞的日子')
    setButtonDisabled(b, false, '过了点赞的日子')
    expect(b.disabled).toBe(false)
    expect(b.hasAttribute('title')).toBe(false)
  })

  it('a link not usable loses its address and its Tab stop, and gets them back', () => {
    const a = button({ label: '下一页', href: '?page=2', disabled: true })
    expect(a.getAttribute('aria-disabled')).toBe('true')
    expect(a.getAttribute('tabindex')).toBe('-1')
    expect(a.hasAttribute('href')).toBe(false)
    setButtonDisabled(a, false)
    expect(a.getAttribute('href')).toBe('?page=2')
    expect(a.hasAttribute('aria-disabled')).toBe(false)
    expect(a.hasAttribute('tabindex')).toBe(false)
  })

  it('a link with no address yet, not usable, stays without one', () => {
    const a = button({ label: '上一页', href: '', disabled: true })
    expect(a.hasAttribute('href')).toBe(false)
  })
})

describe('button: at work', () => {
  it('says so to screen readers, cannot be pressed meanwhile, keeps its words, and comes back', () => {
    const b = button({ variant: 'quiet', size: 'sm', label: '截图', icon: icon() }) as HTMLButtonElement
    setButtonBusy(b, true)
    expect(b.getAttribute('aria-busy')).toBe('true')
    expect(b.hasAttribute('data-busy')).toBe(true)
    expect(b.disabled).toBe(true)
    expect(b.textContent).toBe('截图')
    setButtonBusy(b, false)
    expect(b.hasAttribute('aria-busy')).toBe(false)
    expect(b.hasAttribute('data-busy')).toBe(false)
    expect(b.disabled).toBe(false)
  })
})
