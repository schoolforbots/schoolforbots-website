// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { card, cardAttrs, makeCard } from '../../../src/lib/ui/card'

describe('card', () => {
  it('a plain card is only the class: no padding, the white ground', () => {
    expect(cardAttrs()).toEqual({ class: 'ui-card' })
    expect(cardAttrs({ pad: 'none', tone: 'surface' })).toEqual({ class: 'ui-card' })
  })

  it('the variants are data attributes', () => {
    expect(cardAttrs({ pad: 'lg', tone: 'accent', nested: true, float: true, flat: true, className: 'notice' })).toEqual({
      class: 'ui-card notice',
      'data-pad': 'lg',
      'data-tone': 'accent',
      'data-nested': '',
      'data-float': '',
      'data-flat': '',
    })
  })

  it('makes an element of the page a card, keeping its own classes', () => {
    const li = document.createElement('li')
    li.className = 'table'
    expect(makeCard(li, { nested: true, pad: 'sm' })).toBe(li)
    expect([...li.classList]).toEqual(['table', 'ui-card'])
    expect(li.dataset.pad).toBe('sm')
    expect(li.hasAttribute('data-nested')).toBe(true)
  })

  it('a new card of any element, or a link', () => {
    const section = card('section', { pad: 'md' })
    expect(section.tagName).toBe('SECTION')
    expect(section.className).toBe('ui-card')
    const a = card('div', { href: '/live/' })
    expect(a.tagName).toBe('A')
    expect(a.getAttribute('href')).toBe('/live/')
  })
})
