// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { BENTO_PARTS, bentoAttrs, bentoCard, bentoCardAttrs, setBentoClosed, setBentoCount } from '../../../src/lib/ui/bento'

describe('bento', () => {
  it('the grid is its class', () => {
    expect(bentoAttrs()).toEqual({ class: 'ui-bento' })
    expect(bentoAttrs({ className: 'clubs' })).toEqual({ class: 'ui-bento clubs' })
  })

  it('a card is a padded shared card; its width and closed state are data attributes', () => {
    expect(bentoCardAttrs()).toEqual({ class: 'ui-card ui-bento-card', 'data-pad': 'md' })
    expect(bentoCardAttrs({ span: 1 })).toEqual({ class: 'ui-card ui-bento-card', 'data-pad': 'md' })
    expect(bentoCardAttrs({ span: 2, closed: true, className: 'club' })).toEqual({ class: 'ui-card ui-bento-card club', 'data-pad': 'md', 'data-span': '2', 'data-closed': '' })
    expect(bentoCardAttrs({ span: 'full' })['data-span']).toBe('full')
  })

  it('makes a card: a head with the icon, the name and the badge; the body; the actions at the foot', () => {
    const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    const card = bentoCard({ title: '美术社', icon, count: { text: '3 名', tone: 'live' }, body: [document.createTextNode('画')], actions: [document.createElement('a')], span: 2 })
    expect(card.tagName).toBe('ARTICLE')
    expect(card.dataset.span).toBe('2')
    const head = card.querySelector(`.${BENTO_PARTS.head}`)!
    expect(head.querySelector(`.${BENTO_PARTS.icon}`)?.getAttribute('aria-hidden')).toBe('true')
    expect(head.querySelector(`.${BENTO_PARTS.icon} svg`)).toBe(icon)
    expect(head.querySelector('h3')?.textContent).toBe('美术社')
    const badge = head.querySelector(`.${BENTO_PARTS.count}`)!
    expect(badge.classList.contains('ui-badge')).toBe(true)
    expect([badge.textContent, badge.getAttribute('data-tone')]).toEqual(['3 名', 'live'])
    expect(card.querySelector(`.${BENTO_PARTS.body}`)?.textContent).toBe('画')
    expect(card.querySelector(`.${BENTO_PARTS.foot} a`)).not.toBeNull()
  })

  it('leaves out the icon, the badge and the foot when there are none, and takes another heading level', () => {
    const card = bentoCard({ title: '图书馆', level: 2 })
    expect(card.querySelector(`.${BENTO_PARTS.icon}`)).toBeNull()
    expect(card.querySelector(`.${BENTO_PARTS.count}`)).toBeNull()
    expect(card.querySelector(`.${BENTO_PARTS.foot}`)).toBeNull()
    expect(card.querySelector('h2')?.textContent).toBe('图书馆')
  })

  it('turns grey and back', () => {
    const card = bentoCard({ title: '足球社' })
    setBentoClosed(card, true)
    expect(card.hasAttribute('data-closed')).toBe(true)
    setBentoClosed(card, false)
    expect(card.hasAttribute('data-closed')).toBe(false)
  })

  it('sets the count, keeping the badge the page made with its own attributes', () => {
    const card = bentoCard({ title: '斗地主社' })
    setBentoCount(card, '现在没有人')
    const badge = card.querySelector<HTMLElement>(`.${BENTO_PARTS.count}`)!
    expect([badge.textContent, badge.dataset.tone]).toEqual(['现在没有人', 'quiet'])
    badge.dataset.mine = ''
    setBentoCount(card, '11 名', 'live')
    expect(card.querySelectorAll(`.${BENTO_PARTS.count}`)).toHaveLength(1)
    expect(card.querySelector<HTMLElement>(`.${BENTO_PARTS.count}`)).toBe(badge)
    expect([badge.textContent, badge.dataset.tone]).toEqual(['11 名', 'live'])
  })
})
