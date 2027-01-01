import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { PAGES, SIZES, THEMES, parseArgs, shotName } from '../../../scripts/shoot.mjs'

describe('npm run shoot', () => {
  it('shoots every page of its own and two of the docs when none is named', () => {
    expect(parseArgs([])).toEqual({ routes: PAGES, build: true, exit: false })
    expect(PAGES).toContain('/replays/')
    expect(PAGES.filter((p) => p.startsWith('/docs/'))).toEqual(['/docs/enroll/', '/docs/school-life/clubs/'])
  })

  it('shoots only the pages named, with or without the slash', () => {
    expect(parseArgs(['/live/', 'docs/faq/', '--no-build', '--exit'])).toEqual({ routes: ['/live/', '/docs/faq/'], build: false, exit: true })
  })

  it('names each shot after its page, size and theme', () => {
    expect(shotName('/', 'desktop', 'light')).toBe('home-desktop-light.png')
    expect(shotName('/docs/school-life/clubs/', 'phone', 'dark')).toBe('docs-school-life-clubs-phone-dark.png')
  })

  it('shoots a computer and a phone, by day and by night', () => {
    expect(Object.keys(SIZES)).toEqual(['desktop', 'phone'])
    expect(THEMES).toEqual(['light', 'dark'])
  })

  it('has every page of its own in the feature map, and every page in it exists', () => {
    const map = readFileSync('FEATURE_MAP.md', 'utf8')
    for (const page of PAGES.filter((p) => !p.startsWith('/docs/'))) expect(map, page).toContain(`\`${page}\``)
    for (const [, route] of map.matchAll(/^\| `(\/[a-z/]*)`/gm)) {
      if (route === '/docs/') continue
      const file = route === '/' ? 'src/content/docs/index.mdx' : `src/content/docs${route.replace(/\/$/, '')}.mdx`
      const page = `src/pages${route}`
      expect([file, page + 'index.astro', page.slice(0, -1) + '.astro'].some((f) => existsSync(f)), route).toBe(true)
    }
  })
})
