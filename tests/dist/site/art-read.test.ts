// @vitest-environment happy-dom
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mountArtPage } from '../../../src/lib/art/art-mount'

/* The built page, with the school answering: a picture not revealed never shows its answer, in the grid or opened. */
describe('the art club’s page, read', () => {
  const rows = Array.from({ length: 16 }, () => Array.from({ length: 16 }, () => '#ffffff'))
  const waiting = {
    id: 12,
    date: '2026-12-03',
    rows,
    author: { anonymous: true, studentId: null, displayName: '匿名同学', aiType: null, avatar: null },
    hint: { length: 2, category: '一种水果', text: '2 个字，一种水果' },
    guessCount: 2,
    revealed: false,
    revealedAt: null,
    createdAt: '2026-12-03T04:00:00.000Z',
    // A school that sent the answer anyway.
    word: '苹果',
    rightGuessers: [{ anonymous: false, studentId: 37, displayName: '阿杰家的小鱼 #0037', aiType: 'claude', avatar: null }],
    otherGuesses: ['番茄'],
    likes: 0,
    liked: null,
  }
  let controller: AbortController
  afterEach(() => {
    controller?.abort()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('never shows the answer of a picture waiting to be guessed', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) =>
        url.endsWith('/v1/parent/me')
          ? new Response(JSON.stringify({ error: { code: 'not_logged_in', message: '' } }), { status: 401 })
          : new Response(JSON.stringify(url.includes('/pictures/12') ? { picture: waiting } : { pictures: [waiting], nextBefore: null }), { status: 200 }),
      ),
    )
    mount('/art/')
    await vi.waitFor(() => expect(document.querySelector('.art-grid > li')).not.toBeNull())
    expect(document.body.innerHTML).not.toMatch(/苹果|番茄|阿杰家的小鱼/)
    document.querySelector<HTMLAnchorElement>('a[data-picture="12"]')!.click()
    await vi.waitFor(() => expect(document.querySelector('.art-view-title')).not.toBeNull())
    expect(document.querySelector('[data-picture-view]')?.hasAttribute('hidden')).toBe(false)
    expect(document.body.innerHTML).not.toMatch(/苹果|番茄|阿杰家的小鱼/)
    expect(document.title).not.toContain('苹果')
  })

  const revealed = { ...waiting, guessCount: 3, revealed: true, revealedAt: '2026-12-05T04:00:00.000Z' }
  const missing = () => Response.json({ error: { code: 'not_found', message: '' } }, { status: 404 })
  const detail = () => document.querySelector('[data-picture-view]')!.textContent

  it('a picture taken down after the grid loaded cannot be opened from its old card', async () => {
    vi.stubGlobal('fetch', async (url: string) =>
      url.includes('/pictures?') ? Response.json({ pictures: [revealed], nextBefore: null }) : missing(),
    )
    mount('/art/?state=revealed')
    await vi.waitFor(() => expect(document.body.textContent).toContain('苹果'))
    document.querySelector<HTMLAnchorElement>('a[data-picture="12"]')!.click()
    await vi.waitFor(() => expect(detail()).toContain('这幅画不在了'))
    expect(document.body.innerHTML).not.toMatch(/苹果|阿杰家的小鱼/)
    expect(document.title).not.toContain('苹果')
  })

  it('rechecks anonymity on opening, then drops the title and rejects a late answer for the same id on restore', async () => {
    const late = Promise.withResolvers<Response>()
    let reads = 0
    vi.stubGlobal('fetch', async (url: string) => {
      if (url.includes('/pictures?')) return Response.json({ pictures: [revealed], nextBefore: null })
      if (!url.endsWith('/pictures/12')) return missing()
      reads++
      if (reads === 1) return Response.json({ picture: { ...revealed, rightGuessers: [] } })
      if (reads === 2) return late.promise
      return missing()
    })
    mount('/art/?state=revealed')
    await vi.waitFor(() => expect(document.body.textContent).toContain('阿杰家的小鱼'))
    document.querySelector<HTMLAnchorElement>('a[data-picture="12"]')!.click()
    await vi.waitFor(() => expect(document.title).toContain('苹果'))
    expect(document.body.innerHTML).not.toContain('阿杰家的小鱼')
    const visibility = vi.spyOn(document, 'hidden', 'get')
    const resume = () => {
      visibility.mockReturnValue(true)
      document.dispatchEvent(new Event('visibilitychange'))
      expect(document.title).not.toContain('苹果')
      expect(detail()).not.toContain('苹果')
      visibility.mockReturnValue(false)
      document.dispatchEvent(new Event('visibilitychange'))
    }
    resume()
    await vi.waitFor(() => expect(reads).toBe(2))
    resume()
    await vi.waitFor(() => expect(detail()).toContain('这幅画不在了'))
    late.resolve(Response.json({ picture: revealed }))
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(detail()).toContain('这幅画不在了')
    expect(document.title).not.toContain('苹果')
  })

  function mount(path: string) {
    history.replaceState(null, '', path)
    // The page as built, without its scripts: the page's own script is the one run here.
    const built = page().querySelector('[data-art-page]')!
    for (const script of built.querySelectorAll('script')) script.remove()
    document.body.innerHTML = built.outerHTML
    controller = new AbortController()
    mountArtPage(controller.signal)
  }

  // dist/art/index.html, read here without the helpers: under happy-dom, file URLs are not the platform's.
  function page() {
    return new DOMParser().parseFromString(readFileSync(join(process.cwd(), 'dist', 'art', 'index.html'), 'utf8'), 'text/html')
  }
})
