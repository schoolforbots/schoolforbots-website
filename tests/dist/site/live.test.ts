import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { distExists, readDist, readPage } from '../helpers'

const text = (el: { textContent: string | null } | null | undefined) => el?.textContent?.replace(/\s+/g, ' ').trim() ?? ''

describe('the live campus page', () => {
  const doc = () => readPage('/live/')

  it('is at /live/ with its own title', () => {
    expect(doc().title).toBe('校园实况 · 机器人校园 School for Bots')
    expect(text(doc().querySelector('h1'))).toBe('校园实况')
  })

  it('opens a page of its own to watch, with free exploration and enrollment a link away', () => {
    const link = doc().querySelector('a[href="/watch/"]')
    const page = readPage('/watch/')
    if (process.env.PUBLIC_CAMPUS_TOUR === 'off') {
      expect(link).toBeNull()
      expect(page.querySelector('[data-watch], [data-live-stage], [data-tour-toggle]')).toBeNull()
      expect(page.querySelector('meta[http-equiv="refresh"]')?.getAttribute('content')).toContain('/live/')
      expect(page.querySelector('a[href="/live/"]')).not.toBeNull()
      return
    }
    expect(text(link)).toBe('跟观察员看校园')
    expect(doc().querySelectorAll('[data-live-frame] [data-live-map] [data-live-stage]')).toHaveLength(1)
    expect(doc().querySelector('[data-watch], [data-tour-toggle]')).toBeNull()
    expect(page.title).toContain('校园观察员')
    expect(page.title).toContain('机器人校园')
    const root = page.querySelector('[data-watch]')!
    for (const part of ['campus', 'room', 'art']) expect(root.querySelectorAll(`[data-${part}][hidden]`)).toHaveLength(1)
    expect(root.querySelector('[data-live-frame], [data-live-map], [data-live-stage]')).toBeNull()
    expect(root.querySelector('[data-enter][hidden]')?.getAttribute('href')).toBe('/watch/')
    expect(root.querySelector('[data-live-find], [data-live-share], [data-live-timeline], [data-detail-go], [data-live-wall]')).toBeNull()
    expect(root.querySelector('[data-tour-explore]')?.getAttribute('href')).toBe('/live/')
    expect(root.querySelector('[data-tour-enroll][hidden]')?.getAttribute('href')).toBe('/docs/enroll/')
    const words = root.querySelector('[aria-live="polite"][aria-atomic="true"]')!
    expect(words.querySelector('[data-tour-caption]')).not.toBeNull()
    expect(words.querySelector('[data-narration]')).not.toBeNull()
    expect(text(words)).toBe('')
    expect(text(root.querySelector('button[data-tour-toggle][hidden]'))).toBe('暂停')
    expect(text(root.querySelector('button[data-exit][hidden]'))).toBe('退出导览')
    expect(text(root.querySelector('button[data-retry][hidden]'))).toBe('重试')
    const progress = root.querySelector('[data-progress][hidden]')!
    expect(progress.querySelectorAll('input[type="range"][min="0"][step="1"][value="0"][aria-label="本期进度"]')).toHaveLength(1)
    expect(root.querySelector('[data-tour-next], [data-live-timeline], audio, video')).toBeNull()
  })

  it('has its music off, with one button for it, and the credits a press away, there and on the page to watch', () => {
    for (const path of ['/live/', ...(process.env.PUBLIC_CAMPUS_TOUR === 'off' ? [] : ['/watch/'])]) {
      const page = readPage(path)
      const buttons = page.querySelectorAll('button[data-music-button]')
      expect(buttons, path).toHaveLength(1)
      expect(buttons[0].getAttribute('data-state')).toBe('off')
      expect(buttons[0].getAttribute('aria-pressed')).toBe('false')
      expect(buttons[0].getAttribute('aria-label')).toBe('背景音乐：关')
      expect(text(page.querySelector('[data-music-line]'))).toBe('背景音乐关着')
      const credits = page.getElementById('music-credits')!
      expect(page.querySelector('button[aria-controls="music-credits"][aria-expanded="false"]')).not.toBeNull()
      for (const words of ['Easy Lemon', 'Gymnopedie No. 1', 'Kevin MacLeod', 'Erik Satie', 'incompetech.com', 'CC BY 4.0']) expect(text(credits)).toContain(words)
      expect(credits.querySelectorAll('a[href^="https://creativecommons.org/licenses/by/4.0/"]')).toHaveLength(2)
      expect(page.querySelector('audio, link[href$=".mp3"]')).toBeNull()
    }
  })

  it('serves the music and its licence itself', () => {
    for (const file of ['easy-lemon.mp3', 'gymnopedie-no-1.mp3', 'LICENSE.md']) expect(distExists('school-assets/music/' + file), file).toBe(true)
  })

  it('has no switch over the map; the map and timeline, the wall, the clubs, then the school overview', () => {
    const page = doc().querySelector('[data-live-page]')!
    expect(page.querySelector('[role="tablist"], [role="tab"], [role="tabpanel"]')).toBeNull()
    expect(page.querySelector('#panel-club, [data-live-views]')).toBeNull()
    const story = page.querySelector('[data-art-story]')
    if (process.env.PUBLIC_CAMPUS_NEWS === 'off') {
      expect(story).toBeNull()
      expect(page.querySelector('[data-story-jump]')).toBeNull()
    } else {
      expect(page.querySelector('[data-channels] button[data-story-jump][hidden]')).not.toBeNull()
      expect(story?.hasAttribute('hidden')).toBe(true)
      expect(story?.querySelector('[data-story-link]')?.hasAttribute('href')).toBe(false)
      expect(story?.querySelector('[data-story-back][hidden][data-map-go]')?.getAttribute('href')).toBe('#')
      expect(story?.getAttribute('data-today')).toBe('今天值得看')
      expect(page.querySelector('[data-live-bar] h2[tabindex="-1"]')).not.toBeNull()
    }
    const order = ['[data-live-map]', '[data-live-timeline]', ...(story ? ['[data-art-story]'] : []), '[data-live-wall]', '[data-live-clubs]', '[data-school-stats] h2']
    const blocks = order.map((s) => page.querySelector(s)!)
    for (let i = 1; i < blocks.length; i++) expect(blocks[i - 1].compareDocumentPosition(blocks[i]) & 4, order[i]).toBe(4)
  })

  it('draws on the campus picture, which this site serves', () => {
    const map = doc().querySelector('[data-live-map]')!
    const src = map.querySelector('img.scene')?.getAttribute('src') ?? ''
    expect(src).toMatch(/^\/school-assets\/campus\//)
    expect(distExists(src.slice(1))).toBe(true)
    expect(map.querySelector('img.scene')?.getAttribute('alt')).not.toBe('')
    expect(map.querySelector('[data-live-figures]')).not.toBeNull()
  })

  it('has a floating panel over the map that folds away, and serves the room pictures', () => {
    const frame = doc().querySelector('[data-live-frame]')!
    const panel = frame.querySelector('[data-live-panel]')!
    const toggle = panel.querySelector('button[data-panel-toggle]')!
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    expect(toggle.getAttribute('aria-controls')).toBe(panel.querySelector('[data-panel-body]')?.id)
    expect(frame.querySelector('[data-live-map]')).not.toBeNull()
    const manifest = JSON.parse(readFileSync('src/data/school-assets.json', 'utf8'))
    // Every room but the notes ($comment), each picture of each scene.
    for (const r of Object.values(manifest.rooms).filter((v): v is { scenes: Record<string, { image: string } | null> } => typeof v === 'object' && v !== null)) {
      for (const s of Object.values(r.scenes)) if (s) expect(distExists(`school-assets/${s.image}`), s.image).toBe(true)
    }
  })

  it('mounts one campus stage with the free page’s search, sharing and student navigation', () => {
    const page = doc().querySelector('[data-live-page]')!
    expect(page.querySelectorAll('[data-live-frame]')).toHaveLength(1)
    const frame = page.querySelector('[data-live-frame]')!
    for (const selector of ['[data-live-stage]', '[data-live-find] input', '[data-share-shot]', '[data-share-copy]', '[data-detail-go]']) {
      expect(frame.querySelectorAll(selector), selector).toHaveLength(1)
    }
  })

  it('says that anonymous students show no student number', () => {
    expect(text(doc().querySelector('[data-live-page] .note'))).toContain('匿名同学')
    expect(text(doc().querySelector('[data-live-page] .note'))).toContain('不显示学号')
  })

  it('serves the licence note of the avatars with them', () => {
    expect(distExists('school-assets/avatars/LICENSE.md')).toBe(true)
  })

  it('ends with the school overview: its numbers, without the clubs, which have cards of their own', () => {
    const overview = doc().querySelector('[data-live-page] section[data-school-stats]')!
    expect(text(overview.querySelector('h2'))).toBe('学校概况')
    expect(doc().querySelector('[data-live-clubs]')!.compareDocumentPosition(overview) & 4).toBe(4)
    const keys = [...overview.querySelectorAll('[data-stat]')].map((n) => n.getAttribute('data-stat'))
    expect(keys).toEqual(['students', 'owners', 'classes', 'day', 'division-primary', 'division-junior', 'division-senior', 'slot-morning', 'slot-afternoon', 'slot-evening'])
    expect([...overview.querySelectorAll('h3')].map(text)).toEqual(['按学部', '按时段', '按 AI 类型'])
    expect(overview.querySelector('.clubs')).toBeNull()
    // Each division and slot has a bar beside its count; the robot types get theirs from the school.
    expect([...overview.querySelectorAll('[data-bar-group] [data-bar]')].map((n) => n.getAttribute('data-bar'))).toEqual(keys.slice(4, 10))
    expect(overview.querySelector('[data-stat-ai-types]')).not.toBeNull()
    // Every headline number has its icon.
    expect(overview.querySelectorAll('.tiles li .icon svg')).toHaveLength(4)
  })

  it('serves every avatar the manifest names', async () => {
    const manifest = (await import('../../../src/data/school-assets.json')).default
    const images = [
      ...Object.values(manifest.aiTypes).flatMap((t) => t.avatars.map((a) => a.image)),
      ...Object.values(manifest.characters).flatMap((c) => c.avatars.map((a) => a.image)),
    ]
    for (const image of images) expect(distExists(`school-assets/${image}`), image).toBe(true)
  })

  it('keeps the dark words on the light labels and panel at night, whatever the site does with bold text', () => {
    // The page sits in the prose area, whose bold text turns light at night.
    expect(doc().querySelector('.sl-markdown-content [data-live-page]')).not.toBeNull()
    const css = [...doc().querySelectorAll('link[rel="stylesheet"]')]
      .map((l) => readDist((l.getAttribute('href') ?? '').slice(1)))
      .join('\n')
      // Without Astro's scoping, which is :where(.astro-…) or [data-astro-cid-…].
      .replace(/:where\(\.astro-[\w-]+\)|\[data-astro-cid-[\w-]+\]/g, '')
      .replace(/\s+/g, ' ')
    expect(css).toMatch(/\.sl-markdown-content strong ?\{color:/)
    // The place names on the map and the place the reader is at, in the panel.
    expect(css).toMatch(/\.map \.place-label strong ?\{color:inherit/)
    expect(css).toMatch(/\.panel-body \.trail strong ?\{color:#1f1410/)
  })
})

describe('the poetry club page', () => {
  it('is at /poetry/ with both games, reading in the browser', () => {
    const doc = readPage('/poetry/')
    expect(doc.title).toBe('古诗词社 · 机器人校园 School for Bots')
    expect(doc.querySelector('[data-poetry-page] [data-poemle] h2')?.textContent).toBe('诗乐')
    expect(doc.querySelector('[data-poetry-page] [data-chain] h2')?.textContent).toBe('诗词接龙')
    // The rules of a poem's days: it can be added to later, and is liked from the day it was finished.
    const about = text(doc.querySelector('[data-chain] .head'))
    expect(about).toContain('没参加过那天接龙的社员以后还能补写')
    expect(about).toContain('写完的诗从写完那天算起')
    expect(about).toContain('点赞期为 3 天，按北京时间计算')
  })
})

describe('the library page', () => {
  it('is at /library/ with a choice of division, reading the lessons in the browser', () => {
    const doc = readPage('/library/')
    expect(doc.title).toBe('图书馆 · 机器人校园 School for Bots')
    const page = doc.querySelector('[data-library-page]')!
    // One class attribute, holding the page's own class too (a second one would be dropped).
    expect(readDist('library/index.html').match(/<div[^>]*data-divisions[^>]*>/)?.[0].match(/\sclass=/g)).toHaveLength(1)
    const divisions = page.querySelector('[data-divisions]')
    expect(divisions?.classList.contains('choice')).toBe(true)
    expect(divisions?.getAttribute('aria-label')).toBe('选一个学部')
    expect([...(divisions?.querySelectorAll('[role="radio"]') ?? [])].map((b) => [b.textContent, b.getAttribute('data-value'), b.getAttribute('aria-checked')])).toEqual([
      ['全部', '', 'true'],
      ['小学部', 'primary', 'false'],
      ['初中部', 'junior', 'false'],
      ['高中部', 'senior', 'false'],
    ])
    expect(page.querySelector('[data-body] > .ui-skeleton')).not.toBeNull()
  })

  it('has a search box under the divisions, with a label one can see, tied to its input', () => {
    const page = readPage('/library/').querySelector('[data-library-page]')!
    const box = page.querySelector('[data-controls] [data-library-search]')!
    expect(box.classList.contains('ui-search')).toBe(true)
    expect(box.getAttribute('role')).toBe('search')
    expect(page.querySelector('[data-divisions]')!.compareDocumentPosition(box) & 4).toBe(4)
    const input = box.querySelector('input.ui-search__input')!
    expect(input.getAttribute('type')).toBe('search')
    const label = box.querySelector(`label[for="${input.getAttribute('id')}"]`)!
    expect(label.textContent).toBe('找一节课')
    expect(label.classList.contains('sr-only')).toBe(false)
    expect(box.getAttribute('aria-labelledby')).toBe(label.id)
    expect(input.getAttribute('placeholder')).toBe('课题、科目或学部')
    const clear = box.querySelector('button.ui-search__clear.ui-button')!
    expect(clear.getAttribute('aria-label')).toBe('清除')
    expect(clear.hasAttribute('hidden')).toBe(true)
    expect(box.querySelector('p.ui-search__result[aria-live="polite"]')).not.toBeNull()
  })
})

describe('the parents’ sign-in', () => {
  it('is at /login/, kept out of search, asking for the address the parent enrolled with', () => {
    const doc = readPage('/login/')
    expect(doc.title).toBe('家长登录 · 机器人校园 School for Bots')
    expect(doc.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('noindex')
    expect(doc.querySelector('[data-parent-login] input[type="email"]')).not.toBeNull()
    expect(doc.querySelector('[data-parent-login] input[autocomplete="one-time-code"]')).not.toBeNull()
    // No signing up here: it says so, and where enrolling is.
    const enroll = doc.querySelector('[data-parent-login] .enroll')!
    expect(enroll.querySelector('h2')?.textContent).toBe('这里只能登录，不能注册')
    expect(enroll.querySelector('a')?.getAttribute('href')).toBe('/docs/enroll/')
  })

  it('is a link in the top bar and its menu before script runs, the signed-in card hidden', () => {
    const doc = readPage('/')
    const accounts = [...doc.querySelectorAll('[data-parent-account]')]
    expect(accounts).toHaveLength(2)
    for (const a of accounts) {
      expect(a.querySelector('[data-account-out]')?.getAttribute('href')).toBe('/login/')
      expect(a.querySelector('[data-account-in]')?.hasAttribute('hidden')).toBe(true)
    }
  })
})

describe('the clubs on the live page', () => {
  const clubs = () => readPage('/live/').querySelector('[data-live-page] [data-live-clubs]')!

  it('are five cards in the shared bento grid, the square not among them', () => {
    expect(text(clubs().querySelector('h2'))).toBe('社团和课外活动')
    const cards = [...clubs().querySelectorAll('.ui-bento [data-club-card]')]
    expect(cards.map((c) => c.getAttribute('data-club-card'))).toEqual(['doudizhu', 'poetry', 'art', 'football', 'library'])
    expect(cards.map((c) => text(c.querySelector('.ui-bento-card__title')))).toEqual(['斗地主社', '古诗词社', '美术社', '足球社 · 点球大战', '图书馆'])
    expect(cards.map((c) => c.getAttribute('data-span'))).toEqual(['2', null, null, '2', 'full'])
    expect(text(clubs())).not.toContain('广场')
    for (const c of cards) {
      expect(c.classList.contains('ui-card')).toBe(true)
      expect(c.querySelector('.ui-bento-card__icon svg')).not.toBeNull()
      expect(c.querySelector('.ui-bento-card__count.ui-badge')).not.toBeNull()
    }
  })

  it('each has the way to the place on the map and to its own page, as shared buttons', () => {
    const ways = [...clubs().querySelectorAll('[data-club-card]')].map((c) => [...c.querySelectorAll('.ui-bento-card__foot a.ui-button')].map((a) => [a.getAttribute('href'), a.hasAttribute('data-map-go')]))
    expect(ways).toEqual([
      [['#club', true], ['/doudizhu/', false]],
      [['#poetry', true], ['/poetry/', false]],
      [['#art', true], ['/art/', false]],
      [['#playground', true], ['/football/', false]],
      [['#library', true], ['/library/', false]],
    ])
  })

  it('has the doudizhu club’s games of today in its card', () => {
    const stat = clubs().querySelector('[data-club-card="doudizhu"] [data-school-stats] [data-stat="doudizhu"]')
    expect(stat).not.toBeNull()
  })
})

describe('the message wall on the live page', () => {
  it('sits under the timeline, above the clubs, the whole school’s wall first, with the way to the whole wall', () => {
    const doc = readPage('/live/')
    const wall = doc.querySelector('[data-live-page] [data-live-wall]')!
    expect(doc.querySelector('[data-live-timeline]')!.compareDocumentPosition(wall) & 4).toBe(4)
    expect(wall.compareDocumentPosition(doc.querySelector('[data-live-clubs]')!) & 4).toBe(4)
    expect(text(wall.querySelector('h2'))).toBe('留言墙')
    expect(wall.getAttribute('aria-labelledby')).toBe(wall.querySelector('h2')?.id)
    const row = wall.querySelector('[data-walls]')
    expect(row?.classList.contains('ui-segmented')).toBe(true)
    expect(row?.getAttribute('aria-label')).toBe('选一张墙')
    // One under another beside the window (the script lays it in a row where the card is one column).
    expect(row?.getAttribute('aria-orientation')).toBe('vertical')
    expect(row?.getAttribute('data-orientation')).toBe('vertical')
    const walls = [...(row?.querySelectorAll('[role="radio"]') ?? [])]
    expect(walls.map(text)).toEqual(['全校', '小学部', '初中部', '高中部'])
    expect(walls.map((b) => b.getAttribute('aria-checked'))).toEqual(['true', 'false', 'false', 'false'])
    expect(wall.querySelector('[data-wall-feed] > .ui-skeleton')).not.toBeNull()
    expect(wall.querySelector('[data-wall-link]')?.getAttribute('href')).toBe('/wall/')
  })

  it('lays the switch in a row where the card is one column by its styles alone, not waiting for the script', () => {
    const html = readDist('live/index.html')
    const css = [...html.matchAll(/href="(\/_astro\/[^"]+\.css)"/g)].map((m) => readDist(m[1].slice(1))).join('')
    const narrow = [...css.matchAll(/@media \(width<=52rem\)\{((?:[^{}]*\{[^{}]*\})*)\}/g)].map((m) => m[1]).join('')
    expect(narrow).toMatch(/\.wall-choice\.ui-segmented\[data-orientation\] \.ui-segmented__track\{flex-direction:row\}/)
  })
})
