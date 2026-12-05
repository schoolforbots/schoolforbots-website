// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { notice, noticeAttrs } from '../../../src/lib/ui/notice'

describe('notice', () => {
  it('its class and kind; an empty one unless said', () => {
    expect(noticeAttrs()).toEqual({ class: 'ui-notice', 'data-tone': 'empty' })
    expect(noticeAttrs({ tone: 'error', center: true, boxed: true, className: 'state' })).toEqual({
      class: 'ui-notice state',
      'data-tone': 'error',
      'data-center': '',
      'data-boxed': '',
    })
  })

  it('a paragraph with the words, as text', () => {
    const p = notice('<b>还没有公告。</b>', { tone: 'empty' })
    expect(p.tagName).toBe('P')
    expect(p.textContent).toBe('<b>还没有公告。</b>')
    expect(p.children).toHaveLength(0)
  })

  it('a list item in a list', () => {
    expect(notice('现在没有人。', { tag: 'li' }).tagName).toBe('LI')
  })

  it('a link after the words', () => {
    const p = notice('暂时连不上学校，公告读不到。', { tone: 'error', link: { href: '/docs/help/cannot-connect/', label: '怎么办' } })
    const a = p.querySelector('a')
    expect(a?.getAttribute('href')).toBe('/docs/help/cannot-connect/')
    expect(a?.className).toBe('hl')
    expect(p.textContent).toBe('暂时连不上学校，公告读不到。 怎么办')
  })
})
