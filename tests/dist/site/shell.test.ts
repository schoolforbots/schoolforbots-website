import { readFileSync, statSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { site } from '../../../src/config/site'
import { distPath, listDist, readDist, readPage } from '../helpers'

const pages = ['/', '/docs/enroll/']

// The bar's items; the third-last is a group, whose links are these.
const navLabels = ['入学指南', '教程', '常见问题', '校规', '公告', '校园实况', '课外活动', 'GitHub']
const activityLinks = [
  ['留言墙', '/wall/', 'lucide-messages-square'],
  ['斗地主社', '/doudizhu/', 'lucide-spade'],
  ['古诗词社', '/poetry/', 'lucide-feather'],
  ['足球社', '/football/', 'lucide-goal'],
  ['美术社', '/art/', 'lucide-palette'],
  ['图书馆', '/library/', 'lucide-library-big'],
  ['回放', '/replays/', 'lucide-clapperboard'],
]
const flatLabels = [...navLabels.slice(0, 6), ...activityLinks.map(([label]) => label), 'GitHub']
const footerLabels = ['入学指南', '教程', '常见问题', '校规', '学校状态', 'GitHub']

const text = (el: { textContent: string | null }) => el.textContent?.replace(/\s+/g, ' ').trim() ?? ''

function header(route: string) {
  const el = readPage(route).querySelector('header')
  if (!el) throw new Error(`${route} has no header`)
  return el
}

function footer(route: string) {
  const el = readPage(route).querySelector('[data-site-footer]')
  if (!el) throw new Error(`${route} has no site footer`)
  return el
}

// A URL the browser resolves against this site: relative, root-relative or data:.
function isLocal(url: string): boolean {
  if (url.startsWith('data:')) return true
  return !url.startsWith('//') && !/^[a-z][a-z0-9+.-]*:/i.test(url)
}

function distFiles(): string[] {
  return listDist('').filter((f) => statSync(distPath(f)).isFile())
}

// [ids, classes/attributes/pseudo-classes, types/pseudo-elements] of one selector.
// Covers the plain selectors in this build; :where() counts as nothing.
function specificity(selector: string): [number, number, number] {
  let s = selector.replace(/:where\([^()]*\)/g, '')
  if (/:(is|not|has|matches)\(/.test(s)) throw new Error(`specificity() does not handle ${selector}`)
  const take = (re: RegExp) => {
    const n = s.match(re)?.length ?? 0
    s = s.replace(re, ' ')
    return n
  }
  const attributes = take(/\[[^\]]*\]/g)
  const ids = take(/#[\w-]+/g)
  const pseudoElements = take(/::[\w-]+/g)
  const classes = take(/\.[\w-]+|:[\w-]+(\([^)]*\))?/g)
  const types = take(/[a-z][\w-]*/gi)
  return [ids, attributes + classes, types + pseudoElements]
}

const outranks = (a: number[], b: number[]) => {
  const i = a.findIndex((n, k) => n !== b[k])
  return i !== -1 && a[i] > b[i]
}

// Every `selector { body }` in a stylesheet, including those nested in @media.
function rules(css: string): { selector: string; body: string }[] {
  return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].flatMap(([, list, body]) =>
    list.split(',').map((selector) => ({ selector: selector.trim(), body })),
  )
}

describe('site shell', () => {
  it('both pages share the same top nav', () => {
    for (const route of pages) {
      const bar = header(route).querySelector('.site-header > nav.links')!
      const items = [...bar.querySelectorAll(':scope > ul > [data-nav-item]')]
      expect(items.map((li) => text(li.querySelector(':scope > a, :scope > .ui-menu > .ui-menu__button')!)), route).toEqual(navLabels)
      // The narrow screens' menu has every link, the group's under its name.
      const menu = header(route).querySelector('details.menu nav')!
      expect([...menu.querySelectorAll('a')].map((a) => text(a.querySelector('.panel-label') ?? a)), route).toEqual(flatLabels)
      expect(text(menu.querySelector('.panel-group-title')!), route).toBe('课外活动')
      for (const nav of [bar, menu]) {
        expect(nav.querySelector('a[href^="https://github.com"]')?.getAttribute('href')).toBe(site.repos.org)
      }
      const cta = [...header(route).querySelectorAll('a')].filter((a) => text(a) === '让机器人去上学')
      expect(cta.length, route).toBeGreaterThan(0)
      for (const a of cta) expect(a.getAttribute('href'), route).toBe('/docs/enroll/')
    }
  })

  // Reads every built page with happy-dom: as the docs grow this takes longer than the default 5 s on CI.
  it('every page has the 课外活动 menu in the top bar and its links in the narrow screens’ menu', () => {
    const routes = listDist('index.html')
      .map((f) => `/${f.slice(0, -'index.html'.length)}`)
      .filter((route) => readPage(route).querySelector('header .site-header'))
    expect(routes.length).toBeGreaterThan(5)
    for (const route of routes) {
      const bar = header(route).querySelector('.site-header > nav.links')!
      const group = bar.querySelector('[data-nav-item][data-nav-group]')
      const button = group?.querySelector('.ui-menu__button')
      expect(button && text(button), route).toBe('课外活动')
      expect(button?.getAttribute('aria-haspopup'), route).toBe('menu')
      expect(button?.getAttribute('aria-expanded'), route).toBe('false')
      expect(button?.querySelector('svg.lucide-shapes'), route).not.toBeNull()
      const panel = group?.querySelector('.ui-menu__panel')
      expect(panel?.getAttribute('role'), route).toBe('menu')
      const rows = [...(panel?.querySelectorAll('.ui-menu__item') ?? [])]
      expect(rows.map((a) => [text(a.querySelector('.ui-menu__label')!), a.getAttribute('href')]), route).toEqual(activityLinks.map(([l, h]) => [l, h]))
      rows.forEach((a, i) => {
        expect(a.querySelector(`svg.${activityLinks[i][2]}`), `${route} ${activityLinks[i][0]}`).not.toBeNull()
        expect(text(a.querySelector('.ui-menu__note')!).length, route).toBeGreaterThan(0)
      })
      // A line before 回放.
      expect(rows.at(-1)!.closest('li')?.previousElementSibling?.getAttribute('role'), route).toBe('separator')
      expect(text(rows.at(-1)!.querySelector('.ui-menu__note')!)).toBe('家长登录后看')
      // Without script the menu cannot open: the same links stand in the bar instead (hidden with script by CSS).
      expect([...(group?.querySelectorAll('.group-links a') ?? [])].map((a) => a.getAttribute('href')), route).toEqual(activityLinks.map(([, h]) => h))
      // The narrow screens' menu.
      const menu = header(route).querySelector('details.menu nav')!
      for (const [label, href, icon] of activityLinks) {
        const link = menu.querySelector(`.panel-group a[href="${href}"]`)
        expect(link && text(link).startsWith(label), route).toBe(true)
        expect(link?.querySelector(`svg.${icon}`), route).not.toBeNull()
      }
      // 更多 is there for the script to fold items into, hidden until then: without script everything stays in the bar.
      const more = bar.querySelector('[data-nav-more]')
      expect(more?.hasAttribute('hidden'), route).toBe(true)
      expect(more?.querySelector('button.ui-menu__button')?.getAttribute('aria-haspopup'), route).toBe('menu')
      expect(more?.querySelectorAll('a').length, route).toBe(0)
    }
  }, 30_000)

  it('on a page in the group, the group’s button is marked as current, and the page in its menu', () => {
    for (const [, href] of activityLinks) {
      const head = header(href)
      const group = head.querySelector('[data-nav-group] .ui-menu')!
      expect(group.hasAttribute('data-current'), href).toBe(true)
      const here = [...head.querySelectorAll(`a[href="${href}"]:not([data-account-replays])`)]
      expect(here.length, href).toBe(3)
      for (const a of here) expect(a.getAttribute('aria-current'), href).toBe('page')
      expect(head.querySelectorAll('[aria-current="page"]').length, href).toBe(3)
    }
    expect(header('/live/').querySelector('[data-nav-group] .ui-menu')!.hasAttribute('data-current')).toBe(false)
    expect(header('/').querySelector('[data-nav-group] .ui-menu')!.hasAttribute('data-current')).toBe(false)
  })

  it('a menu’s card is shown at once on opening, so the arrows can move the focus into it', () => {
    const css = listDist('.css').map(readDist).join('\n')
    const open = rules(css).filter((r) => /^\.ui-menu__panel\[data-open\]$/.test(r.selector))
    expect(open.length).toBeGreaterThan(0)
    expect(open.map((r) => r.body).join(';')).toMatch(/transition-property:\s*opacity,\s*transform/)
  })

  it('the theme toggle names the theme that is on and what pressing it does', () => {
    for (const route of pages) {
      const buttons = [...header(route).querySelectorAll('sfb-theme-toggle button')]
      expect(buttons.length, route).toBeGreaterThan(0)
      for (const button of buttons) {
        expect(button.getAttribute('type')).toBe('button')
        // The name comes from the visible word, so it must not be overridden.
        expect(button.hasAttribute('aria-label')).toBe(false)
        expect(text(button.querySelector('.day')!)).toBe('白天，点按换成晚自习（深色模式）')
        expect(text(button.querySelector('.night')!)).toBe('晚自习，点按换成白天')
        expect(button.querySelector('.day .sr-only')).not.toBeNull()
        expect(button.querySelector('.night .sr-only')).not.toBeNull()
      }
    }
  })

  it('the search button shows a Lucide magnifier in place of Starlight’s own', () => {
    for (const route of pages) {
      const search = header(route).querySelector('[data-search]')
      const button = search?.querySelector('button[data-open-modal]')
      expect(button?.getAttribute('aria-label'), route).toBe('搜索')
      const icon = [...(search?.children ?? [])].find((el) => el.tagName.toLowerCase() === 'svg')
      expect(icon?.getAttribute('class'), route).toMatch(/(^|\s)lucide-search(\s|$)/)
      expect(icon?.getAttribute('aria-hidden'), route).toBe('true')
    }
    // Starlight's glyph inside the button is hidden, and the Lucide one lets clicks through.
    const css = listDist('.css').map(readDist).join('\n')
    const body = (selector: RegExp) =>
      rules(css)
        .filter((r) => selector.test(r.selector))
        .map((r) => r.body)
        .join(';')
    expect(body(/button\[data-open-modal\]\s*>\s*svg$/)).toMatch(/visibility:\s*hidden/)
    expect(body(/^\.magnifier(:where\([^)]*\))?$/)).toMatch(/pointer-events:\s*none/)
  })

  it('without scripts the theme switch is hidden', () => {
    for (const route of pages) {
      const html = readDist(route === '/' ? 'index.html' : `${route.slice(1)}index.html`)
      const head = html.slice(0, html.indexOf('</head>'))
      const css = head.match(/<noscript><style>([^<]*)<\/style><\/noscript>/)?.[1] ?? ''
      const hide = rules(css).find((r) => /display:\s*none/.test(r.body))
      expect(hide?.selector, route).toMatch(/sfb-theme-toggle$/)
      // Any other rule on the switch element itself that sets display must rank lower.
      const sheets = [
        ...listDist('.css').map(readDist),
        ...[...html.matchAll(/<style[^>]*>([^<]*)<\/style>/g)].map((m) => m[1]),
      ]
      const rivals = sheets
        .flatMap(rules)
        .filter((r) => r.selector !== hide?.selector && /display\s*:/.test(r.body))
        .filter((r) => /(^|[\s>+~])sfb-theme-toggle(?![\w-])[^\s>+~]*$/.test(r.selector))
      expect(rivals.length, route).toBeGreaterThan(0)
      for (const rival of rivals) {
        const ours = specificity(hide?.selector ?? '')
        expect(outranks(ours, specificity(rival.selector)), `${hide?.selector} vs ${rival.selector}`).toBe(true)
      }
    }
  })

  it('the footer has every link and the help address', () => {
    for (const route of pages) {
      const el = footer(route)
      const links = [...el.querySelectorAll('nav a')]
      expect(links.map(text), route).toEqual(footerLabels)
      const href = (label: string) => links.find((a) => text(a) === label)?.getAttribute('href')
      expect(href('学校状态'), route).toBe(site.statusFile)
      expect(href('GitHub'), route).toBe(site.repos.org)
      expect(el.querySelector('a[href="mailto:help@schoolforbots.org"]'), route).not.toBeNull()
      expect([...el.querySelectorAll('[data-qq-group]')].map((p) => p.textContent?.replace(/\s+/g, '')), route).toEqual([
        '家长群（QQ）：1137264978',
        '同学群（QQ）：1131862087',
      ])
      // The pictures' licences (the avatars are CrossPet's, under CC BY-NC-SA 4.0) are one click away.
      const license = el.querySelector('[data-assets-license]')
      expect(license?.textContent?.trim(), route).toBe('素材授权')
      expect(license?.getAttribute('href'), route).toBe('https://github.com/schoolforbots/schoolforbots-assets/blob/main/LICENSE')
    }
  })

  it('the brick dado closes the footer and is hidden from screen readers', () => {
    for (const route of pages) {
      const dado = footer(route).querySelector('[data-dado]')
      expect(dado, route).not.toBeNull()
      expect(dado?.getAttribute('aria-hidden'), route).toBe('true')
      expect(dado?.nextElementSibling, route).toBeNull()
    }
  })

  it('nothing loads from another host', () => {
    const assets = [
      ['link[rel~="stylesheet"]', 'href'],
      ['link[rel~="preload"]', 'href'],
      ['link[rel~="modulepreload"]', 'href'],
      ['link[rel~="icon"]', 'href'],
      ['script[src]', 'src'],
      ['img[src]', 'src'],
    ] as const
    const html = listDist('.html')
    expect(html.length).toBeGreaterThan(0)
    for (const file of html) {
      const doc = readPage(`/${file}`)
      for (const [selector, attr] of assets) {
        for (const el of doc.querySelectorAll(selector)) {
          const url = el.getAttribute(attr) ?? ''
          expect(isLocal(url), `${file}: ${selector} ${url}`).toBe(true)
        }
      }
      for (const el of doc.querySelectorAll('source[srcset]')) {
        for (const candidate of (el.getAttribute('srcset') ?? '').split(',')) {
          const url = candidate.trim().split(/\s+/)[0]
          expect(isLocal(url), `${file}: source ${url}`).toBe(true)
        }
      }
    }
    for (const file of listDist('.css')) {
      const css = readDist(file)
      expect(css, file).not.toMatch(/url\(\s*["']?http/i)
      expect(css, file).not.toContain('@import')
    }
    for (const file of distFiles()) {
      const body = readFileSync(distPath(file), 'latin1')
      expect(body, file).not.toContain('fonts.googleapis')
      expect(body, file).not.toContain('fonts.gstatic')
    }
  })

  it('no emoji anywhere', () => {
    for (const file of listDist('.html')) {
      const found = readDist(file).match(/\p{Extended_Pictographic}/gu) ?? []
      expect(found.filter((c) => !['©', '®', '™'].includes(c)), file).toEqual([])
    }
  })

  it('the homepage has a description and a share image', () => {
    const doc = readPage('/')
    expect(doc.querySelector('meta[name="description"]')?.getAttribute('content')).toMatch(/\S/)
    const image = doc.querySelector('meta[property="og:image"]')?.getAttribute('content') ?? ''
    expect(new URL(image).href).toBe(image)
    expect(image).toBe(`${site.url}/og.png`)
  })

  it('the homepage tells search engines every name the school goes by, and no other page repeats it', () => {
    const scripts = readPage('/').querySelectorAll('script[type="application/ld+json"]')
    expect(scripts.length).toBe(1)
    const data = JSON.parse(scripts[0].textContent ?? '')
    const byType = Object.fromEntries(data['@graph'].map((n: { '@type': string }) => [n['@type'], n]))
    for (const type of ['Organization', 'WebSite']) {
      expect(byType[type].name, type).toBe(site.name)
      expect(byType[type].alternateName, type).toEqual([site.englishName, 'schoolforbots'])
      expect(byType[type].url, type).toBe(`${site.url}/`)
    }
    expect(byType.Organization.sameAs).toContain(site.repos.org)
    expect(byType.WebSite.publisher['@id']).toBe(byType.Organization['@id'])
    expect(readPage('/docs/enroll/').querySelector('script[type="application/ld+json"]')).toBeNull()
  })

  it('the share image is a 1200 by 630 PNG', () => {
    const png = readFileSync(distPath('og.png'))
    expect(png.subarray(1, 4).toString('latin1')).toBe('PNG')
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630])
  })

  it('the browser bar takes the colour of the top of the page in both themes', () => {
    for (const route of pages) {
      const doc = readPage(route)
      const light = doc.querySelector('meta[name="theme-color"][media="(prefers-color-scheme: light)"]')
      const dark = doc.querySelector('meta[name="theme-color"][media="(prefers-color-scheme: dark)"]')
      expect(light?.getAttribute('content'), route).toBe('#FDF4E3')
      expect(dark?.getAttribute('content'), route).toBe('#141D19')
    }
  })

  it('the favicon is the logo', () => {
    for (const route of pages) {
      expect(readPage(route).querySelector('link[rel~="icon"]')?.getAttribute('href'), route).toBe('/favicon.svg')
    }
    expect(readDist('favicon.svg')).toContain('#D45113')
  })

  it('iOS gets a 180 by 180 PNG of the logo for a page saved to the home screen', () => {
    for (const route of pages) {
      expect(readPage(route).querySelector('link[rel="apple-touch-icon"]')?.getAttribute('href'), route).toBe('/apple-touch-icon.png')
    }
    const png = readFileSync(distPath('apple-touch-icon.png'))
    expect(png.subarray(1, 4).toString('latin1')).toBe('PNG')
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([180, 180])
  })
})
