import { describe, expect, it } from 'vitest'
import { listDist, readDist, readPage } from '../helpers'
import { FORM } from '../../../scripts/mock-questionnaire.mjs'
import { portraitPath, questionnairePath } from '../../../src/config/site'

const file = `${questionnairePath.slice(1)}index.html`

describe('the parents’ questionnaire, as built', () => {
  it('says what it is and not what it asks: the questions come from the school', () => {
    const html = readDist(file)
    expect(readPage(questionnairePath).querySelector('h1')!.textContent!.trim()).toBe('家长问卷')
    for (const words of [...FORM.intro, ...FORM.questions.map((q) => q.title)]) expect(html).not.toContain(words)
    for (const js of listDist('.js')) for (const q of FORM.questions) expect(readDist(js), js).not.toContain(q.title)
  })

  it('is not for search engines, nor in the site’s own search or the site map', () => {
    const page = readPage(questionnairePath)
    expect(page.querySelector('meta[name="robots"]')!.getAttribute('content')).toBe('noindex')
    expect(page.querySelector('[data-pagefind-body]')).toBeNull()
    const map = readDist('sitemap-0.xml')
    expect(map).not.toContain(questionnairePath)
    // The rest is still there.
    for (const route of ['/login/', '/poetry/', '/docs/enroll/']) expect(map).toContain(`${route}</loc>`)
  })

  it('without script says what is missing', () => {
    expect(readPage(questionnairePath).querySelector('[data-questionnaire] noscript')!.textContent).toContain('请打开脚本后再来填')
  })

  it('goes by the calendar alone for the maintenance banner, here and where pictures are handed in only', () => {
    const marked = listDist('.html').filter((f) => readDist(f).includes('data-calendar-only'))
    expect(marked.map((f) => f.replaceAll('\\', '/'))).toEqual([`${portraitPath.slice(1)}index.html`, file].sort())
  })

  it('has every way in hidden until the school says it is open', () => {
    for (const route of ['/', '/login/', '/docs/enroll/', questionnairePath]) {
      const links = [...readPage(route).querySelectorAll(`a[href="${questionnairePath}"]`)]
      expect(links.length, route).toBeGreaterThanOrEqual(2)
      for (const a of links) expect(a.closest('[hidden]'), `${route} ${a.outerHTML.slice(0, 80)}`).not.toBeNull()
    }
  })
})
