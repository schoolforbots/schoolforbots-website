// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readStory } from '../../../src/lib/live/art-story'
import { mountArtReads } from '../../../src/lib/live/clubs'
import { storyLink } from '../../../src/lib/live/story-link'
import { revealed } from '../art/fixtures'

const latest = { pictureId: 11, date: '2026-12-04', revealedAt: '2026-12-03T23:30:00.000Z' }
const picture = { ...revealed, revealedAt: '2026-12-04T07:30:00+08:00' }
const now = Date.parse(latest.revealedAt) + 1000
const missing = () => Response.json({ error: { code: 'not_found' } }, { status: 404 })
const closed = () => Response.json({ error: { code: 'club_closed' } }, { status: 503 })
const empty = () => Response.json({ pictures: [], nextBefore: null })

describe('choosing a public reveal', () => {
  function select(candidate: unknown, detail: unknown = picture) {
    const fetch = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      expect(init?.credentials).toBeUndefined()
      expect(init?.cache).toBe('no-store')
      return String(url).endsWith('latest-reveal') ? Response.json({ latest: candidate }) : Response.json({ picture: detail })
    })
    const result = readStory({ fetch, api: 'https://school.test', timeoutMs: 1000 }, () => now, () => null)
    return { fetch, result }
  }

  it('uses the reveal day, not the drawing day or UTC date, and drops the answer, guesses and identities', async () => {
    const { result, fetch } = select(latest)
    expect(await result).toEqual({
      omit: 11, story: { edition: 'today', id: 11, at: Date.parse(latest.revealedAt), rows: expect.any(Array), clue: '2 个字，一种水果' },
    })
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      'https://school.test/v1/clubs/art/latest-reveal', 'https://school.test/v1/clubs/art/pictures/11',
    ])
  })

  it('does not read details for empty, invalid, previous-day or future candidates', async () => {
    for (const value of [null, {}, { ...latest, pictureId: 0 }, { ...latest, pictureId: 2 ** 31 },
      { ...latest, date: '2026-12-03' }, { ...latest, revealedAt: '2026-12-04T07:30:00' },
      { ...latest, date: '2026-12-03', revealedAt: '2026-12-03T12:00:00Z' }, { ...latest, revealedAt: '2026-12-04T12:00:00Z' }]) {
      const { result, fetch } = select(value)
      expect(await result).toEqual({})
      expect(fetch).toHaveBeenCalledOnce()
    }
  })

  it('omits a stale gallery thumbnail even when the detail is no longer usable', async () => {
    for (const changes of [{ id: 9 }, { revealed: false }, { word: '  ' }, { rows: [] }, { revealedAt: null },
      { revealedAt: '2026-12-03T23:30:01Z' }]) {
      expect(await select(latest, { ...picture, ...changes }).result).toEqual({ omit: 11 })
    }
  })

  it('uses no free-form hint text, no answer inside the category and no unreliable character count', async () => {
    const answer = { ...picture, word: 'AB', hint: { length: 2, category: '介绍 ａ。Ｂ！', text: 'AB' } }
    expect(await select(latest, answer).result).toMatchObject({ story: { clue: '2 个字' } })
    expect(await select(latest, { ...answer, word: 'ABC' }).result).toMatchObject({ story: { clue: '' } })
  })
})

describe('the story and the existing art club card', () => {
  let controller: AbortController
  let root: HTMLElement
  let slot: HTMLElement
  let club: HTMLElement
  let calls: string[]
  let detail: () => Response | Promise<Response>
  let index: () => Response
  let gallery: () => Response | Promise<Response>
  const tick = (ms = 0) => vi.advanceTimersByTimeAsync(ms)
  const mount = () => mountArtReads(root, controller.signal)

  beforeEach(() => {
    vi.stubEnv('PUBLIC_CAMPUS_NEWS', 'on')
    vi.useFakeTimers()
    vi.setSystemTime(now)
    controller = new AbortController()
    document.body.innerHTML = `<main><button data-story-jump hidden></button><section data-art-story data-today="今天值得看" hidden><div data-story-pending></div>
      <div data-story-content><div data-story-picture></div><span data-story-heading></span><time data-story-time></time>
      <p data-story-clue></p><a data-story-link>去看答案</a><a data-story-back hidden>回到此刻校园</a></div></section>
      <section data-club-card="art"><div data-club-body></div></section></main>`
    root = document.querySelector('main')!
    slot = root.querySelector('[data-art-story]')!
    club = root.querySelector('[data-club-card]')!
    calls = []
    detail = () => Response.json({ picture })
    index = () => Response.json({ latest })
    gallery = () => Response.json({ pictures: [picture], nextBefore: null })
    vi.stubGlobal('fetch', async (url: string) => {
      calls.push(url)
      if (url.endsWith('latest-reveal')) return index()
      if (url.endsWith('/11')) return detail()
      if (url.endsWith('state=waiting')) return empty()
      return gallery()
    })
  })
  afterEach(() => {
    controller.abort()
    vi.restoreAllMocks()
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('renders the same pixels once, without a duplicate, a false empty state, or a spoiler for screen readers', async () => {
    mount()
    await tick()
    expect(slot.hidden).toBe(false)
    expect(slot.querySelector('svg')?.getAttribute('viewBox')).toBe('0 0 16 16')
    expect(slot.querySelector('time')?.textContent).toBe('12月4日 07:30 揭晓')
    expect(slot.querySelector('a')?.getAttribute('href')).toBe('/art/?state=revealed&picture=11')
    expect(slot.querySelector('a')?.getAttribute('aria-label')).toContain('2 个字，一种水果')
    expect(root.innerHTML).not.toMatch(/樱桃|小鱼|番茄|还没有画作/)
    expect(club.querySelectorAll('a')).toHaveLength(0)
    expect(calls).toHaveLength(4)
    expect(root.querySelector('[data-story-jump]')?.hasAttribute('hidden')).toBe(true)
  })

  it('skips both story reads when news is disabled', async () => {
    vi.stubEnv('PUBLIC_CAMPUS_NEWS', 'off')
    vi.setSystemTime(Date.parse('2026-12-05T00:10:00+08:00'))
    const change = vi.fn()
    storyLink(change, controller.signal)(true, null)
    await tick()
    expect(calls).toHaveLength(0)
    expect(change).not.toHaveBeenCalled()
  })

  it('checks only on quiet nights, reuses a verified link across ticks and drops it when the campus wakes up', async () => {
    const change = vi.fn()
    const check = storyLink(change, controller.signal)
    check(true, null)
    expect(calls).toHaveLength(0)
    vi.setSystemTime(Date.parse('2026-12-05T00:10:00+08:00'))
    check(false, null)
    expect(calls).toHaveLength(0)
    check(true, null)
    await tick()
    check(true, null)
    expect(calls).toHaveLength(2)
    expect(change).toHaveBeenCalledWith({ href: '/live/?story=11', title: '12月4日校园回顾' })
    check(false, null)
    expect(change).toHaveBeenLastCalledWith()
  })

  it('never promotes a late response or a removed picture on another page', async () => {
    vi.setSystemTime(Date.parse('2026-12-05T05:58:00+08:00'))
    const change = vi.fn()
    const check = storyLink(change, controller.signal)
    const late = Promise.withResolvers<Response>()
    detail = () => late.promise
    check(true, null)
    await tick()
    window.dispatchEvent(new Event('pagehide'))
    late.resolve(Response.json({ picture }))
    await tick()
    detail = missing
    check(true, null)
    await tick()
    expect(change.mock.calls.flat()).toEqual([])
    expect(calls).toHaveLength(4)
  })

  it.each([['11', 1], ['12', 0]])('jumps only to the exact revalidated picture for story=%s', async (id, visits) => {
    vi.setSystemTime(Date.parse('2026-12-05T00:10:00+08:00'))
    history.replaceState(null, '', '/live/?keep=yes&story=' + id)
    const scroll = vi.spyOn(slot, 'scrollIntoView')
    mount()
    await tick()
    expect(scroll).toHaveBeenCalledTimes(visits)
    expect(location.search).toBe('?keep=yes')
    const jump = root.querySelector<HTMLButtonElement>('[data-story-jump]')!
    expect(jump.hidden).toBe(false)
    expect(jump.textContent).toContain('12月4日校园回顾')
    jump.click()
    expect(scroll).toHaveBeenCalledTimes(visits + 1)
    expect(document.activeElement).toBe(slot.querySelector('[data-story-link]'))
    await tick(60_000)
    expect(scroll).toHaveBeenCalledTimes(visits + 1)
    detail = missing
    await tick(60_000)
    expect(jump.hidden).toBe(true)
  })

  it('dates a recap by reveal day even across empty days and years, then restores today on a new reveal', async () => {
    vi.setSystemTime(Date.parse('2027-01-01T00:20:00+08:00'))
    mount()
    await tick()
    expect(slot.hidden).toBe(false)
    expect(slot.getAttribute('aria-label')).toBe('2026年12月4日校园回顾')
    expect(slot.querySelector('[data-story-heading]')?.textContent).toBe('2026年12月4日校园回顾')
    expect(slot.querySelector('time')?.textContent).toBe('07:30 揭晓')
    expect(slot.querySelector('[data-story-back]')?.hasAttribute('hidden')).toBe(false)
    expect(slot.querySelector('a')?.search).toBe('?state=revealed&picture=11')
    expect(club.querySelector('svg')).toBeNull()
    expect(slot.textContent).not.toMatch(/樱桃|小鱼|番茄|今天/)
    const revealedAt = new Date().toISOString()
    index = () => Response.json({ latest: { ...latest, date: '2027-01-01', revealedAt } })
    detail = () => Response.json({ picture: { ...picture, revealedAt } })
    await tick(60_000)
    expect(slot.getAttribute('aria-label')).toBe('今天值得看')
    expect(slot.querySelector('[data-story-back]')?.hasAttribute('hidden')).toBe(true)
    expect(slot.querySelector('time')?.textContent).toBe('1月1日 00:20 揭晓')
  })

  it('withdraws at midnight, revalidates as a recap and never restores the old picture after removal', async () => {
    vi.setSystemTime(Date.parse('2026-12-04T23:59:59+08:00'))
    mount()
    await tick()
    expect(slot.getAttribute('aria-label')).toBe('今天值得看')
    await tick(1000)
    expect(slot.hidden).toBe(true)
    await tick(59_000)
    expect(slot.getAttribute('aria-label')).toBe('12月4日校园回顾')
    expect(calls.filter(url => url.endsWith('/11'))).toHaveLength(2)
    window.dispatchEvent(new Event('pagehide'))
    detail = missing
    window.dispatchEvent(new Event('pageshow'))
    await tick()
    expect(slot.hidden).toBe(true)
    expect(root.querySelector('svg, [data-story-link][href]')).toBeNull()
    expect(slot.textContent).not.toContain('12月4日')
  })

  it('expires at 06:00 school time, even without another poll, and skips older details by day', async () => {
    vi.setSystemTime(Date.parse('2026-12-05T05:59:59+08:00'))
    mount()
    await tick(999)
    expect(slot.hidden).toBe(false)
    await tick(1)
    expect(slot.hidden).toBe(true)
    await tick(59_000)
    expect(calls.filter(url => url.endsWith('/11'))).toHaveLength(1)
    expect(slot.hidden).toBe(true)
    expect(club.querySelector('svg')).not.toBeNull()
  })

  it('rejects a recap held back by the concurrent gallery until daylight', async () => {
    vi.setSystemTime(Date.parse('2026-12-05T05:59:59+08:00'))
    const late = Promise.withResolvers<Response>()
    gallery = () => late.promise
    mount()
    await tick()
    expect(calls.some(url => url.endsWith('/11'))).toBe(true)
    await tick(1000)
    late.resolve(empty())
    await tick()
    expect(slot.hidden).toBe(true)
  })

  it('excludes the missing original before taking four other thumbnails, even if the list arrives last', async () => {
    detail = missing
    const late = Promise.withResolvers<Response>()
    gallery = () => late.promise
    mount()
    await tick()
    late.resolve(Response.json({ pictures: [11, 12, 13, 14, 15].map(id => ({ ...picture, id })), nextBefore: null }))
    await tick()
    expect(slot.hidden).toBe(true)
    expect([...club.querySelectorAll('a')].map(a => a.search)).toEqual([12, 13, 14, 15].map(id => '?state=revealed&picture=' + id))
  })

  it('does not retry a rate limit or reveal a duplicate in the waiting list', async () => {
    detail = () => new Response(null, { status: 429 })
    vi.stubGlobal('fetch', async (url: string) => {
      calls.push(url)
      if (url.endsWith('latest-reveal')) return index()
      if (url.endsWith('/11')) return detail()
      return Response.json({ pictures: [11, 12].map(id => ({ ...picture, revealed: false, id })), nextBefore: null })
    })
    mount()
    await tick(59_999)
    expect(calls).toHaveLength(3)
    expect(slot.hidden).toBe(true)
    expect(club.textContent).toContain('最新 1 幅')
    expect(club.querySelector('a')?.search).toBe('?picture=12')
  })

  it('keeps the gallery usable with an older school, but closes both on a club closure', async () => {
    index = missing
    mount()
    await tick()
    expect(slot.hidden).toBe(true)
    expect(club.querySelector('a')).not.toBeNull()
    index = closed
    await tick(60_000)
    expect(club.hasAttribute('data-closed')).toBe(true)
    expect(root.querySelector('svg')).toBeNull()
  })

  it('does not flash a placeholder on empty days and clears a closed club before a slow gallery returns', async () => {
    index = () => Response.json({ latest: null })
    mount()
    await tick()
    expect(slot.hidden).toBe(true)
    expect(club.querySelector('svg')).not.toBeNull()
    const late = Promise.withResolvers<Response>()
    gallery = () => late.promise
    index = closed
    await tick(60_000)
    expect(slot.hidden).toBe(true)
    expect(club.querySelector('svg')).toBeNull()
    late.resolve(Response.json({ pictures: [picture], nextBefore: null }))
    await tick()
    expect(club.hasAttribute('data-closed')).toBe(true)
  })

  it('does not restore a story in the same round after a day conflict clears', async () => {
    vi.setSystemTime(Date.parse('2026-12-04T15:59:59.000Z'))
    const late = Promise.withResolvers<Response>()
    detail = () => late.promise
    const update = mount()
    await tick()
    update(Date.now() + 2000)
    update(null)
    late.resolve(Response.json({ picture }))
    await tick()
    expect(slot.hidden).toBe(true)
  })

  it('expires at the original deadline even when the response took five seconds', async () => {
    const slow = Promise.withResolvers<Response>()
    detail = () => slow.promise
    mount()
    await tick(5000)
    slow.resolve(Response.json({ picture }))
    await tick(54_999)
    expect(slot.hidden).toBe(false)
    await tick(1)
    expect(slot.hidden).toBe(true)
    expect(slot.querySelector('svg, a[href]')).toBeNull()
    expect(calls).toHaveLength(4)
  })

  it('withdraws at school midnight and respects fresh conflicting school samples', async () => {
    vi.setSystemTime(Date.parse('2026-12-04T15:59:59.000Z'))
    const update = mount()
    await tick()
    expect(slot.hidden).toBe(false)
    update(Date.now() + 2000)
    expect(slot.hidden).toBe(true)
    window.dispatchEvent(new Event('pagehide'))
    update(null)
    window.dispatchEvent(new Event('pageshow'))
    await tick()
    expect(slot.hidden).toBe(false)
    await tick(1000)
    expect(slot.hidden).toBe(true)
  })

  it('ignores a late success after hiding and returning to a removed picture, and stops on unmount', async () => {
    const first = Promise.withResolvers<Response>()
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
    detail = () => first.promise
    mount()
    await tick()
    expect(calls).toHaveLength(0)
    hidden.mockReturnValue(false)
    document.dispatchEvent(new Event('visibilitychange'))
    await tick()
    window.dispatchEvent(new Event('pagehide'))
    detail = missing
    window.dispatchEvent(new Event('pageshow'))
    await tick()
    first.resolve(Response.json({ picture }))
    await tick()
    expect(calls.filter(url => url.endsWith('/11'))).toHaveLength(2)
    expect(root.querySelector('svg, a[href]')).toBeNull()
    controller.abort()
    await tick(120_000)
    expect(calls.filter(url => url.endsWith('/11'))).toHaveLength(2)
  })

  it('adds no requests without the story slot', async () => {
    slot.remove()
    mount()
    await tick()
    expect(calls).toHaveLength(2)
    expect(club.querySelector('a')).not.toBeNull()
  })
})
