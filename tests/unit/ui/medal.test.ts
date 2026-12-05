// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { medal, medalAttrs } from '../../../src/lib/ui/medal'

describe('medal', () => {
  it('its class and place', () => {
    expect(medalAttrs(1)).toEqual({ class: 'ui-medal', 'data-place': '1' })
    expect(medalAttrs(3, { className: 'podium' })).toEqual({ class: 'ui-medal podium', 'data-place': '3' })
  })

  it('a span with the place in it', () => {
    const m = medal(2)
    expect(m.tagName).toBe('SPAN')
    expect([m.textContent, m.dataset.place, m.className]).toEqual(['2', '2', 'ui-medal'])
  })
})
