// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { BUBBLE_WAIT, bubble, bubbleAttrs, markRuns, setBubbleContinued, waitingBubbles } from '../../../src/lib/ui/bubble'
import { skeleton } from '../../../src/lib/ui/skeleton'

const text = (el: Element | null | undefined) => el?.textContent?.replace(/\s+/g, ' ').trim() ?? ''

describe('bubble', () => {
  it('its class, and whether it continues a run', () => {
    expect(bubbleAttrs()).toEqual({ class: 'ui-bubble' })
    expect(bubbleAttrs({ continued: true, className: 'note' })).toEqual({ class: 'ui-bubble note', 'data-continued': '' })
  })

  it('a face hidden from screen readers, the line over the bubble, then the quote and the words in the bubble', () => {
    const face = document.createElement('span')
    face.className = 'face'
    const at = document.createElement('time')
    at.textContent = '10:24'
    const b = bubble({ face, who: ['阿杰家的小鱼', ' #0037'], meta: [at], quote: '回复 小林：今天好难', text: '我也觉得' })
    expect(b.tagName).toBe('LI')
    expect([...b.children].map((c) => c.className)).toEqual(['ui-bubble__face', 'ui-bubble__main'])
    const faceBox = b.querySelector('.ui-bubble__face')!
    expect(faceBox.getAttribute('aria-hidden')).toBe('true')
    expect(faceBox.firstElementChild).toBe(face)
    const main = b.querySelector('.ui-bubble__main')!
    expect([...main.children].map((c) => c.className)).toEqual(['ui-bubble__head', 'ui-bubble__body'])
    const head = b.querySelector('.ui-bubble__head')!
    expect(head.tagName).toBe('P')
    expect(text(head.querySelector('.ui-bubble__who'))).toBe('阿杰家的小鱼 #0037')
    expect(head.lastElementChild).toBe(at)
    const body = b.querySelector('.ui-bubble__body')!
    expect([...body.children].map((c) => c.className)).toEqual(['ui-bubble__quote', 'ui-bubble__text'])
    expect(text(body.querySelector('.ui-bubble__quote'))).toBe('回复 小林：今天好难')
    expect(text(body.querySelector('.ui-bubble__text'))).toBe('我也觉得')
  })

  it('no quote when it answers nothing, another element when asked, and words as text', () => {
    const b = bubble({ as: 'div', who: '匿名同学', text: '<b>hi</b>' })
    expect(b.tagName).toBe('DIV')
    expect(b.querySelector('.ui-bubble__quote')).toBeNull()
    expect(b.querySelector('b')).toBeNull()
    expect(text(b.querySelector('.ui-bubble__text'))).toBe('<b>hi</b>')
  })

  it('said in a picture (point): no face and no line over it, the tail on the side of the one saying it', () => {
    expect(bubbleAttrs({ point: 'up' })).toEqual({ class: 'ui-bubble', 'data-point': 'up' })
    const b = bubble({ as: 'div', point: 'right', text: '看我的！', className: 'pg-bubble' })
    expect(b.getAttribute('class')).toBe('ui-bubble pg-bubble')
    expect(b.getAttribute('data-point')).toBe('right')
    expect(b.querySelector('.ui-bubble__face')).toBeNull()
    expect(b.querySelector('.ui-bubble__head')).toBeNull()
    expect([...b.children].map((c) => c.className)).toEqual(['ui-bubble__main'])
    expect(text(b.querySelector('.ui-bubble__body > .ui-bubble__text'))).toBe('看我的！')
    // A name, when given, still goes over it.
    expect(text(bubble({ point: 'left', who: '匿名同学', text: '…' }).querySelector('.ui-bubble__who'))).toBe('匿名同学')
  })

  it('runs the same speaker’s bubbles together, never those who cannot be told apart', () => {
    const list = document.createElement('ol')
    const who = ['a', 'a', 'b', '', '', 'b', 'b', 'b']
    for (const w of who) {
      const b = bubble({ who: w || '匿名同学', text: '…' })
      b.dataset.speaker = w
      list.append(b)
    }
    markRuns(list, (el) => el.dataset.speaker || null)
    const runs = () => [...list.children].map((el) => el.hasAttribute('data-continued'))
    expect(runs()).toEqual([false, true, false, false, false, false, true, true])
    // The first of a run taken away: the next one becomes the first and shows its face again.
    list.children[5]!.remove()
    markRuns(list, (el) => el.dataset.speaker || null)
    expect(runs()).toEqual([false, true, false, false, false, false, true])
    setBubbleContinued(list.children[0]!, true)
    expect(list.children[0]!.hasAttribute('data-continued')).toBe(true)
  })

  it('placeholder bubbles: a face beside a name over a bubble, in a skeleton that draws them so', () => {
    const wait = skeleton(waitingBubbles(2.5), { what: '留言墙', className: BUBBLE_WAIT })
    expect(wait.classList.contains('ui-bubble-wait')).toBe(true)
    const rows = wait.querySelectorAll(':scope > .ui-skeleton__row')
    expect(rows).toHaveLength(4)
    for (const row of rows) {
      expect(row.querySelector(':scope > .ui-skeleton__circle')?.getAttribute('style')).toContain('2.5rem')
      expect(row.querySelector(':scope > .ui-skeleton__stack > .ui-skeleton__stack')).not.toBeNull()
    }
  })
})
