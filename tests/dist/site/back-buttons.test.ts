import { describe, expect, it } from 'vitest'
import { readPage } from '../helpers'
import { backButton } from '../../../src/lib/ui/back-button'

/*
 * The ways back from something opened to its list, and the sign-in page's controls: buttons that look like buttons,
 * not text links. A way back built with the site is the same as one made in the browser (backButton()).
 */
const BACKS: [route: string, href: string, words: string][] = [
  ['/replays/', '/replays/', '回到回放列表'],
  ['/art/', '/art/', '回到画廊'],
  ['/library/', '/library/', '回到目录'],
  ['/football/', '/football/', '回到比赛列表'],
]

/** What a button is: its tag, class, look, address, icon and words. */
function shape(el: Element) {
  const svg = el.querySelector('svg')
  return {
    tag: el.tagName.toLowerCase(),
    // The page's scoping class (astro-…) left out: it is how the page places it, not what it is.
    class: (el.getAttribute('class') ?? '').split(/\s+/).filter((c) => !c.startsWith('astro-')).join(' '),
    variant: el.getAttribute('data-variant'),
    size: el.getAttribute('data-size'),
    href: el.getAttribute('href'),
    icon: svg ? [svg.getAttribute('class'), svg.getAttribute('width'), svg.getAttribute('aria-hidden')] : null,
    children: [...el.children].map((c) => c.tagName.toLowerCase()),
    words: el.querySelector('.ui-button__label')?.textContent?.trim(),
  }
}

describe('ways back', () => {
  it.each(BACKS)('%s: a small quiet button back to the list, the same as backButton()', (route, href, words) => {
    const doc = readPage(route)
    const back = doc.querySelector('[data-back]')!
    expect(back).not.toBeNull()
    expect(shape(back as unknown as Element)).toEqual(shape(backButton({ href, label: words, className: 'back' }, doc as unknown as Document)))
  })
})

describe('the sign-in page', () => {
  const page = () => readPage('/login/')

  it('resending and changing the address are buttons, not text links', () => {
    for (const s of ['[data-resend]', '[data-change]']) {
      const b = page().querySelector(s)!
      expect(b.tagName).toBe('BUTTON')
      expect(b.getAttribute('data-variant')).toBe('quiet')
    }
  })

  it('signed in, 看回放 is the main button of the step', () => {
    const actions = [...page().querySelectorAll('[data-step="done"] .actions > .ui-button')]
    expect(actions.map((b) => [b.getAttribute('data-variant'), b.textContent?.trim()])).toEqual([
      ['strong', '看回放'],
      // Hidden until the school says the questionnaire is open.
      ['secondary', '填问卷'],
      ['secondary', '回到原来的页面'],
      ['secondary', '退出登录'],
    ])
  })
})
