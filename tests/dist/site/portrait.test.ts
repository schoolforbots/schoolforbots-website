import { describe, expect, it } from 'vitest'
import { listDist, readDist, readPage } from '../helpers'
import { portraitPath, questionnairePath } from '../../../src/config/site'

describe('handing in a student’s picture, as built', () => {
  it('is not for search engines, nor in the site’s own search or the site map; every other page still is', () => {
    const page = readPage(portraitPath)
    expect(page.querySelector('h1')!.textContent!.trim()).toBe('交形象图')
    expect(page.querySelector('meta[name="robots"]')!.getAttribute('content')).toBe('noindex')
    expect(page.querySelector('[data-pagefind-body]')).toBeNull()
    const mapped = [...readDist('sitemap-0.xml').matchAll(/<loc>[^<]*?:\/\/[^/<]+([^<]*)<\/loc>/g)].map((m) => m[1]).sort()
    const built = listDist('.html')
      .map((f) => `/${f.replaceAll('\\', '/')}`)
      .filter((f) => f.endsWith('/index.html'))
      .map((f) => f.slice(0, -'index.html'.length))
    expect(built.filter((r) => !mapped.includes(r)).sort()).toEqual([portraitPath, questionnairePath])
  })

  it('says what a picture has to be, and without script what is missing', () => {
    const place = readPage(portraitPath).querySelector('[data-portrait]')!
    for (const words of ['PNG 或 WebP', '5 MB', '4096 像素', '400 像素', '1.2 倍', '10%', '不收真人照片', '谁都能看']) expect(place.querySelector('[data-rules]')!.textContent).toContain(words)
    expect(place.querySelector('noscript')!.textContent).toContain('请打开脚本后再来')
    expect(place.querySelector('input')).toBeNull()
  })

  it('has two ways in on every page, hidden until the school says so', () => {
    for (const route of ['/', '/login/', '/docs/enroll/', portraitPath]) {
      const links = [...readPage(route).querySelectorAll(`a[href="${portraitPath}"]`)]
      expect(links.length, route).toBe(2)
      for (const a of links) expect(a.closest('[hidden]'), route).not.toBeNull()
    }
  })

  it('leaves its own scripts off the homepage', () => {
    const words = '这个浏览器不让网页细看图片'
    const own = listDist('.js').filter((f) => readDist(f).includes(words))
    expect(own).toHaveLength(1)
    expect(readDist('index.html')).not.toContain(own[0].replaceAll('\\', '/').split('/').at(-1))
  })
})
