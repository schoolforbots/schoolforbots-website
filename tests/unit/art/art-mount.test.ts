// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { galleryBody, galleryShapes, mountArtPage, OTHERS_SHOWN, pictureCard, pictureView, pixelArt, RIGHT_SHOWN } from '../../../src/lib/art/art-mount'
import { parsePicture, parseRows, type ArtPicture } from '../../../src/lib/art/art'
import { segmented } from '../../../src/lib/ui/segmented'
import { skeleton } from '../../../src/lib/ui/skeleton'
import { allAnonymous, crowded, longNames, nobodyRight, revealed, rows, waiting } from './fixtures'

// What the eye reads: a student name's sentence for screen readers left out.
const text = (n: Element) => seen(n).textContent?.replace(/\s+/g, ' ').trim() ?? ''
function seen<T extends Node>(n: T): T {
  const c = n.cloneNode(true) as Element
  c.querySelectorAll?.('.ui-student-name .sr-only').forEach((x) => x.remove())
  return c as unknown as T
}
const signedOut = { signedIn: false, canSignIn: true }
const pic = (v: unknown) => parsePicture(v) as ArtPicture

describe('a pixel picture', () => {
  it('is 16×16, every cell its colour, edges kept sharp', () => {
    const svg = pixelArt(parseRows(rows)!, '像素画')
    expect(svg.getAttribute('viewBox')).toBe('0 0 16 16')
    expect(svg.getAttribute('shape-rendering')).toBe('crispEdges')
    expect(svg.getAttribute('role')).toBe('img')
    expect(svg.getAttribute('aria-label')).toBe('像素画')
    // The colour of each cell, from the rectangles drawn.
    const cell = (x: number, y: number) =>
      [...svg.querySelectorAll('rect')].find((r) => Number(r.getAttribute('y')) === y && Number(r.getAttribute('x')) <= x && x < Number(r.getAttribute('x')) + Number(r.getAttribute('width')))?.getAttribute('fill')
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) expect(cell(x, y), `${x},${y}`).toBe(rows[y][x].toLowerCase())
    expect([...svg.querySelectorAll('rect')].every((r) => r.getAttribute('height') === '1')).toBe(true)
  })
})

describe('picture dates at New Year in Beijing', () => {
  afterEach(() => vi.useRealTimers())

  it.each([
    ['2026-12-31T15:59:59Z', '12月3日'],
    ['2026-12-31T16:00:00Z', '2026年12月3日'],
  ])('shows the school date on the card, in its title and in the opened picture at %s', (now, date) => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(now))
    const card = pictureCard(pic(waiting), signedOut)
    const full = pictureCard(pic(crowded), signedOut)
    const view = pictureView(pic(waiting), signedOut)
    expect(text(card.querySelector('.art-meta')!)).toBe(`${date} · 2 人猜过`)
    expect(full.querySelector('.art-meta')?.getAttribute('title')).toBe(`${date} · 76 人猜过`)
    expect(text(view.querySelector('.art-view-meta')!)).toBe(`${date} · 待猜`)
  })
})

describe('the grid', () => {
  it('a waiting picture: a link to it, its hint, who drew it, when and how many guessed, the likes; never the answer', () => {
    const li = pictureCard(pic(waiting), signedOut)
    expect(li.classList.contains('ui-card')).toBe(true)
    const a = li.querySelector<HTMLAnchorElement>('a[data-picture="12"]')!
    expect(a.getAttribute('href')).toBe('/art/?picture=12')
    expect(a.querySelector('svg')?.getAttribute('aria-label')).toBe('像素画，提示：2 个字，一种水果，匿名同学画的')
    expect(text(li.querySelector('.art-hint')!)).toBe('2 个字，一种水果')
    expect(text(li.querySelector('.art-who')!)).toBe('匿名同学')
    expect(li.querySelector('.art-who img')?.getAttribute('src')).toContain('/school-assets/')
    expect(li.querySelector('.like')?.getAttribute('aria-label')).toBe('点赞，4 个赞')
    expect(li.querySelector('.art-word')).toBeNull()
    expect(li.outerHTML).not.toContain('苹果')
  })

  it('a revealed picture shows its answer', () => {
    const li = pictureCard(pic(revealed), signedOut)
    expect(text(li.querySelector('.art-word')!)).toBe('答案 樱桃')
    expect(li.querySelector('a')?.getAttribute('href')).toBe('/art/?state=revealed&picture=11')
    expect(li.querySelector('.like')?.getAttribute('aria-pressed')).toBe('true')
  })

  it('a card ends with one row, the like button last in it, whatever is written above', () => {
    for (const p of [waiting, revealed, nobodyRight, crowded, allAnonymous, { ...waiting, author: longNames[0], likes: 0 }]) {
      const li = pictureCard(pic(p), signedOut)
      const foot = li.lastElementChild!
      expect(foot.classList.contains('art-foot')).toBe(true)
      expect(foot.lastElementChild?.classList.contains('like-box')).toBe(true)
      expect(li.querySelectorAll('.like').length).toBe(1)
    }
  })

  it('a revealed card: the answer, the first who guessed right in order and the first other words, "+N" for the rest', () => {
    const li = pictureCard(pic(revealed), signedOut)
    expect(li.hasAttribute('data-revealed')).toBe(true)
    expect(li.querySelector('.art-card-top > a.art-open')).not.toBeNull()
    expect(text(li.querySelector('.art-result-right .art-result-label')!)).toBe('猜对的同学 · 2 人')
    expect([...li.querySelectorAll('.art-right-few > li')].map(text)).toEqual(['已离校的同学', '阿杰家的小鱼#0037'])
    expect([...li.querySelectorAll('.art-others-few .ui-badge')].map(text)).toEqual(['番茄', '红球'])
    expect(li.querySelector('.art-more')).toBeNull()
    // Nobody right; no other word.
    expect(text(pictureCard(pic(nobodyRight), signedOut).querySelector('.art-result-right')!)).toBe('猜对的同学没有人猜对')
    expect(text(pictureCard(pic(allAnonymous), signedOut).querySelector('.art-result-others')!)).toBe('别人猜过的词没有别的词')
  })

  it('dozens right and dozens of other words: a few of each, the rest a "+N" said in full to screen readers', () => {
    const li = pictureCard(pic(crowded), signedOut)
    const right = [...li.querySelectorAll('.art-right-few > li')]
    expect(right.length).toBe(RIGHT_SHOWN + 1)
    expect(right.slice(0, RIGHT_SHOWN).map(text)).toEqual(['阿杰家的小鱼0#0400', '匿名同学', '阿杰家的小鱼2#0402'])
    const more = right[RIGHT_SHOWN].querySelector('.art-more-mark')!
    expect(more.querySelector('[aria-hidden="true"]')?.textContent).toBe(`+${36 - RIGHT_SHOWN}`)
    expect(more.querySelector('.sr-only')?.textContent).toBe(`还有 ${36 - RIGHT_SHOWN} 人猜对，打开这幅画看全部`)
    expect(more.getAttribute('title')).toBe(more.querySelector('.sr-only')?.textContent)
    const words = [...li.querySelectorAll('.art-others-few > li')]
    expect(words.length).toBe(OTHERS_SHOWN + 1)
    expect(text(words[OTHERS_SHOWN].querySelector('[aria-hidden="true"]')!)).toBe(`+${40 - OTHERS_SHOWN}`)
    expect(text(li.querySelector('.art-result-others .art-result-label')!)).toBe('别人猜过的词 · 40 个')
  })

  it('anonymous classmates each on their own, with the anonymous look and no number; counted in the "+N"', () => {
    const li = pictureCard(pic(allAnonymous), signedOut)
    const right = [...li.querySelectorAll('.art-right-few > li')]
    expect(right.slice(0, RIGHT_SHOWN).map(text)).toEqual(['匿名同学', '匿名同学', '匿名同学'])
    expect(right.slice(0, RIGHT_SHOWN).every((r) => r.querySelector('.rp-avatar img') !== null)).toBe(true)
    expect(text(right[RIGHT_SHOWN].querySelector('[aria-hidden="true"]')!)).toBe('+1')
    expect(li.querySelector('.ui-badge.rp-number')).toBeNull()
    expect(text(li.querySelector('.art-by')!)).toBe('匿名同学')
    // In the picture, all four.
    expect([...pictureView(pic(allAnonymous), signedOut).querySelectorAll('.art-right li')].map(text)).toEqual(['匿名同学', '匿名同学', '匿名同学', '匿名同学'])
  })

  it('what a card cuts short is whole in its title, and in the page for screen readers', () => {
    const li = pictureCard(pic(crowded), signedOut)
    const word = li.querySelector('.art-word-text')!
    expect(word.textContent).toBe(crowded.word)
    expect(word.getAttribute('title')).toBe(crowded.word)
    const painter = li.querySelector('.art-by .art-who-name')!
    expect(painter.getAttribute('title')).toBe(longNames[0].displayName)
    expect(li.querySelector('.art-hint')?.getAttribute('title')).toBe('2 个字，一种水果')
    const guess = li.querySelector('.art-guess')!
    expect(guess.textContent).toBe('Supercalifragilisticexpialidocious')
    expect(guess.getAttribute('title')).toBe('Supercalifragilisticexpialidocious')
  })

  it('the revealed ones are a grid of their own (larger cards); the waiting ones the usual', () => {
    expect(galleryBody({ pictures: [pic(revealed)], nextBefore: null }, 'revealed', signedOut).className).toBe('art-grid art-grid-revealed')
    expect(galleryBody({ pictures: [pic(waiting)], nextBefore: null }, 'waiting', signedOut).className).toBe('art-grid')
  })

  it('the states: none yet, none revealed, closed, unreadable', () => {
    const empty = { pictures: [], nextBefore: null }
    expect(text(galleryBody(empty, 'waiting', signedOut))).toBe('还没有画作。')
    expect(text(galleryBody(empty, 'revealed', signedOut))).toBe('还没有揭晓的画。')
    expect(text(galleryBody('closed', 'waiting', signedOut))).toBe('美术社暂时关闭，开放以后这里会显示画作。')
    expect(text(galleryBody('unreachable', 'waiting', signedOut))).toBe('暂时读不到美术社的画，过一会儿再来看看。')
    for (const s of ['closed', 'unreachable'] as const) expect(galleryBody(s, 'waiting', signedOut).classList.contains('ui-notice')).toBe(true)
  })
})

describe('a picture opened', () => {
  it('waiting: the hint, who drew it, how many guessed and that three reveal it; no answer anywhere', () => {
    const view = pictureView(pic(waiting), signedOut)
    expect(text(view.querySelector('.art-view-title')!)).toBe('这幅画是什么？')
    const facts = [...view.querySelectorAll('.art-fact')].map((f) => [text(f.querySelector('dt')!), text(f.querySelector('dd')!)])
    expect(facts).toEqual([
      ['提示', '2 个字 一种水果'],
      ['画的人', '匿名同学'],
      ['猜的人', '已有 2 人猜过，满 3 人揭晓'],
    ])
    // The hint is said once: not the tags and then the same words again.
    expect(text(view.querySelector('.art-fact dd')!).split('水果')).toHaveLength(2)
    expect(view.outerHTML).not.toContain('苹果')
    expect(view.outerHTML).not.toContain('番茄')
    expect(view.querySelector('.art-right')).toBeNull()
  })

  it('revealed: the answer, who guessed it in order with their avatars, the other words', () => {
    const view = pictureView(pic(revealed), signedOut)
    expect(text(view.querySelector('.art-view-title')!)).toBe('答案 樱桃')
    expect([...view.querySelectorAll('.art-right li')].map(text)).toEqual(['已离校的同学', '阿杰家的小鱼#0037'])
    expect(view.querySelectorAll('.art-right .rp-avatar').length).toBe(2)
    expect([...view.querySelectorAll('.art-others .ui-badge')].map(text)).toEqual(['番茄', '红球'])
    expect(text(pictureView(pic(nobodyRight), signedOut))).toContain('没有人猜对')
  })

  it('the like button sits in the heading, beside the title, not under the facts', () => {
    for (const p of [waiting, revealed, crowded]) {
      const view = pictureView(pic(p), signedOut)
      expect(view.querySelector('.art-view-head > .art-view-like .like')).not.toBeNull()
      expect(view.querySelector('.art-view-side .like')).toBeNull()
    }
    // Everyone, in full.
    const view = pictureView(pic(crowded), signedOut)
    expect(view.querySelectorAll('.art-right li').length).toBe(36)
    expect(view.querySelectorAll('.art-others li').length).toBe(40)
  })

  it('the states: gone, closed, unreadable', () => {
    expect(text(pictureView('missing', signedOut))).toBe('这幅画不在了。')
    expect(text(pictureView('closed', signedOut))).toBe('美术社暂时关闭，开放以后这里会显示画作。')
    expect(text(pictureView('unreachable', signedOut))).toBe('暂时读不到这幅画，过一会儿再来看看。')
  })
})

describe('liking a picture', () => {
  afterEach(() => vi.unstubAllGlobals())
  const like = (ctx: { signedIn: boolean; canSignIn: boolean }, status = 200, body: unknown = { likes: 5, liked: true }) => {
    const calls: [string, RequestInit | undefined][] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        calls.push([url, init])
        return new Response(JSON.stringify(body), { status })
      }),
    )
    const li = pictureCard(pic(waiting), ctx)
    document.body.replaceChildren(li)
    const button = li.querySelector<HTMLButtonElement>('button.like')!
    const note = li.querySelector<HTMLElement>('.like-note')!
    return { button, note, calls }
  }

  it('signed in: liked at once, with the cookie, and the count the school gives', async () => {
    const { button, calls } = like({ signedIn: true, canSignIn: true })
    button.click()
    expect(button.getAttribute('aria-pressed')).toBe('true')
    await vi.waitFor(() => expect(button.disabled).toBe(false))
    expect(calls[0][0]).toMatch(/\/v1\/clubs\/art\/pictures\/12\/like$/)
    expect(calls[0][1]?.method).toBe('PUT')
    expect(calls[0][1]?.credentials).toBe('include')
    expect(button.getAttribute('aria-label')).toBe('已点赞，5 个赞')
  })

  it('signed out: to the sign-in page and back here, nothing asked', () => {
    const assign = vi.fn()
    vi.stubGlobal('location', { hostname: 'localhost', pathname: '/art/', search: '?picture=12', assign })
    const { button, calls } = like({ signedIn: false, canSignIn: true })
    button.click()
    expect(assign).toHaveBeenCalledWith('/login/?next=%2Fart%2F%3Fpicture%3D12')
    expect(calls).toEqual([])
  })

  it('a preview that cannot sign in says so', () => {
    const { button, note } = like({ signedIn: false, canSignIn: false })
    button.click()
    expect(note.hidden).toBe(false)
    expect(note.textContent).toBe('这是网站的预览，不能登录点赞。')
  })

  it('a picture gone (404 not_found): back as it was, greyed, and says so; closed (503): try later', async () => {
    const gone = like({ signedIn: true, canSignIn: true }, 404, { error: { code: 'not_found', message: '' } })
    gone.button.click()
    await vi.waitFor(() => expect(gone.note.hidden).toBe(false))
    expect(gone.note.textContent).toBe('这幅画不在了。')
    expect(gone.button.disabled).toBe(true)
    expect(gone.button.getAttribute('aria-pressed')).toBe('false')
    const closed = like({ signedIn: true, canSignIn: true }, 503, { error: { code: 'club_closed', message: '' } })
    closed.button.click()
    await vi.waitFor(() => expect(closed.note.hidden).toBe(false))
    expect(closed.note.textContent).toBe('美术社暂时关闭，过一会儿再来点赞。')
    expect(closed.button.disabled).toBe(false)
  })
})

describe('the page', () => {
  let controller: AbortController
  let answers: ((r: Response) => void)[]
  let asked: string[]

  beforeEach(() => {
    controller = new AbortController()
    answers = []
    asked = []
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        // Signed out.
        if (url.endsWith('/v1/parent/me')) return Promise.resolve(new Response(JSON.stringify({ error: { code: 'not_logged_in', message: '' } }), { status: 401 }))
        asked.push(url)
        return new Promise<Response>((r) => answers.push(r))
      }),
    )
    history.replaceState(null, '', '/art/')
    // As ArtGallery.astro renders it.
    document.body.innerHTML = `<div data-art-page>
      <div data-list><div data-state-box></div><div data-body></div><div data-more></div></div>
      <section data-picture-view hidden><a data-back href="/art/">回到画廊</a><div data-picture></div></section>
    </div>`
    const row = segmented({ label: '看哪些画', options: [{ value: 'waiting', label: '待猜' }, { value: 'revealed', label: '已揭晓' }], value: 'waiting' })
    row.dataset.state = ''
    document.querySelector('[data-state-box]')!.replaceWith(row)
    document.querySelector('[data-body]')!.append(skeleton(galleryShapes()))
  })
  afterEach(() => {
    controller.abort()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200 })
  const q = <T extends Element = HTMLElement>(s: string) => document.querySelector<T>(s)!
  const page = (first: number, n: number, revealedOnes = false, nextBefore: number | null = null) => ({
    pictures: Array.from({ length: n }, (_, i) => ({ ...(revealedOnes ? revealed : waiting), id: first - i })),
    nextBefore,
  })

  it('reads the waiting pictures, twenty at a time, and the next twenty on asking', async () => {
    mountArtPage(controller.signal)
    await vi.waitFor(() => expect(asked.length).toBe(1))
    expect(asked[0]).toMatch(/\/v1\/clubs\/art\/pictures\?state=waiting$/)
    answers.shift()!(ok(page(60, 20, false, 41)))
    await vi.waitFor(() => expect(document.querySelectorAll('.art-grid > li').length).toBe(20))
    expect(document.body.textContent).not.toContain('苹果')
    const more = q<HTMLButtonElement>('[data-more] button')
    expect(text(more)).toBe('再看 20 幅')
    more.click()
    await vi.waitFor(() => expect(asked.length).toBe(2))
    expect(asked[1]).toMatch(/\?state=waiting&before=41$/)
    answers.shift()!(ok(page(40, 5)))
    await vi.waitFor(() => expect(document.querySelectorAll('.art-grid > li').length).toBe(25))
    // No more after the last page.
    expect(q('[data-more]').children.length).toBe(0)
  })

  it('switches to the revealed ones, keeping it in the address', async () => {
    mountArtPage(controller.signal)
    await vi.waitFor(() => expect(asked.length).toBe(1))
    answers.shift()!(ok(page(60, 2)))
    await vi.waitFor(() => expect(document.querySelectorAll('.art-grid > li').length).toBe(2))
    q<HTMLElement>('[data-state] [data-value="revealed"]').click()
    expect(location.search).toBe('?state=revealed')
    await vi.waitFor(() => expect(asked.length).toBe(2))
    expect(asked[1]).toMatch(/\?state=revealed$/)
    answers.shift()!(ok(page(59, 1, true)))
    await vi.waitFor(() => expect(text(q('.art-word'))).toBe('答案 樱桃'))
  })

  it('opens a picture in the page, and the back button returns to the grid', async () => {
    mountArtPage(controller.signal)
    await vi.waitFor(() => expect(asked.length).toBe(1))
    answers.shift()!(ok(page(60, 3)))
    await vi.waitFor(() => expect(document.querySelectorAll('.art-grid > li').length).toBe(3))
    q<HTMLAnchorElement>('a[data-picture="59"]').click()
    expect(location.search).toBe('?picture=59')
    expect(q('[data-picture-view]').hidden).toBe(false)
    expect(q('[data-list]').hidden).toBe(true)
    await vi.waitFor(() => expect(asked.length).toBe(2))
    expect(asked[1]).toMatch(/\/pictures\/59$/)
    answers.shift()!(ok({ picture: { ...waiting, id: 59 } }))
    await vi.waitFor(() => expect(q('.art-view-title')).not.toBeNull())
    expect(text(q('.art-view-title'))).toBe('这幅画是什么？')
    expect(document.activeElement?.classList.contains('art-view-title')).toBe(true)
    expect(document.title).toBe('一幅待猜的画 · 美术社 · 机器人校园 School for Bots')
    const goBack = vi.spyOn(history, 'back').mockImplementation(() => {})
    q<HTMLAnchorElement>('[data-back]').click()
    expect(goBack).toHaveBeenCalledOnce()
    goBack.mockRestore()
    history.replaceState(null, '', '/art/')
    window.dispatchEvent(new PopStateEvent('popstate'))
    await vi.waitFor(() => expect(asked.length).toBe(3))
    expect(asked[2]).toMatch(/\/pictures\/59$/)
    answers.shift()!(ok({ picture: { ...waiting, id: 59 } }))
    await vi.waitFor(() => expect(document.activeElement?.getAttribute('data-picture')).toBe('59'))
    expect(q('[data-picture-view]').hidden).toBe(true)
    expect(q('[data-list]').hidden).toBe(false)
    expect(document.querySelectorAll('.art-grid > li')).toHaveLength(3)
  })

  it('waits to read a picture opened in a background tab until it first becomes visible', async () => {
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
    history.replaceState(null, '', '/art/?picture=999')
    mountArtPage(controller.signal)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(asked).toEqual([])
    hidden.mockReturnValue(false)
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.waitFor(() => expect(asked.length).toBe(1))
    expect(asked[0]).toMatch(/\/pictures\/999$/)
    answers.shift()!(new Response(null, { status: 500 }))
    await vi.waitFor(() => expect(text(q('[data-picture]'))).toContain('暂时读不到这幅画'))
  })

  it('drops the answer on pagehide and checks for closure once on return', async () => {
    history.replaceState(null, '', '/art/?state=revealed&picture=11')
    mountArtPage(controller.signal)
    await vi.waitFor(() => expect(asked.length).toBe(1))
    answers.shift()!(ok({ picture: { ...revealed, id: 11 } }))
    await vi.waitFor(() => expect(document.title).toContain('樱桃'))
    window.dispatchEvent(new Event('pagehide'))
    expect(document.title).not.toContain('樱桃')
    expect(document.body.innerHTML).not.toContain('樱桃')
    window.dispatchEvent(new Event('pageshow'))
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.waitFor(() => expect(asked.length).toBe(2))
    answers.shift()!(new Response(JSON.stringify({ error: { code: 'club_closed', message: '' } }), { status: 503 }))
    await vi.waitFor(() => expect(text(q('[data-picture]'))).toContain('美术社暂时关闭'))
    expect(document.title).not.toContain('樱桃')
  })

  it('opens the picture in the address straight away; one gone says so', async () => {
    history.replaceState(null, '', '/art/?picture=999')
    mountArtPage(controller.signal)
    await vi.waitFor(() => expect(asked.length).toBe(1))
    expect(asked[0]).toMatch(/\/v1\/clubs\/art\/pictures\/999$/)
    expect(q('[data-picture] .ui-skeleton')).not.toBeNull()
    answers.shift()!(new Response(JSON.stringify({ error: { code: 'not_found', message: '' } }), { status: 404 }))
    await vi.waitFor(() => expect(text(q('[data-picture]'))).toBe('这幅画不在了。'))
  })

  it('a revealed picture from the address: its answer, in the tab’s title too', async () => {
    history.replaceState(null, '', '/art/?state=revealed&picture=11')
    mountArtPage(controller.signal)
    await vi.waitFor(() => expect(asked.length).toBe(1))
    answers.shift()!(ok({ picture: revealed }))
    await vi.waitFor(() => expect(text(q('.art-view-title'))).toBe('答案 樱桃'))
    expect(document.title).toBe('樱桃 · 美术社 · 机器人校园 School for Bots')
    expect(q<HTMLAnchorElement>('[data-back]').getAttribute('href')).toBe('/art/?state=revealed')
  })

  it('the club closed', async () => {
    mountArtPage(controller.signal)
    await vi.waitFor(() => expect(asked.length).toBe(1))
    answers.shift()!(new Response(JSON.stringify({ error: { code: 'club_closed', message: '' } }), { status: 503 }))
    await vi.waitFor(() => expect(text(q('[data-body]'))).toBe('美术社暂时关闭，开放以后这里会显示画作。'))
  })
})
