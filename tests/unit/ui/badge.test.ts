// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { badge, badgeAttrs } from '../../../src/lib/ui/badge'

describe('badge', () => {
  it('its class, tone and size; num and md unless said', () => {
    expect(badgeAttrs()).toEqual({ class: 'ui-badge', 'data-tone': 'num', 'data-size': 'md' })
    expect(badgeAttrs({ tone: 'outline', size: 'sm', dot: true, className: 'tag' })).toEqual({
      class: 'ui-badge tag',
      'data-tone': 'outline',
      'data-size': 'sm',
      'data-dot': '',
    })
  })

  it('a span with the words, as text', () => {
    const b = badge('<i>维护</i>', { tone: 'outline' })
    expect(b.tagName).toBe('SPAN')
    expect(b.textContent).toBe('<i>维护</i>')
    expect(b.children).toHaveLength(0)
    expect(b.dataset.tone).toBe('outline')
  })
})
