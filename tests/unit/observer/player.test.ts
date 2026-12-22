// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest'
import { sample } from '../../../scripts/mock-observer.mjs'
import { mountObserver } from '../../../src/lib/observer/player'

vi.mock('../../../src/lib/observer/scene', () => ({
  landscape: async () => document.createElement('div'),
}))

let dispose: (() => void) | undefined
afterEach(() => {
  dispose?.()
  vi.unstubAllGlobals()
  document.body.replaceChildren()
})

function viewer(intercept?: (path: string, query: URLSearchParams) => Promise<Response | undefined>) {
  const root = document.createElement('main')
  root.innerHTML = `<section><div data-landscape></div><div data-art hidden></div><div data-skeleton></div>
    <div data-message></div><button data-retry></button><a data-enter></a></section>
    <span data-kind></span><span data-date></span><span data-time></span><a data-tour-enroll></a>
    <div data-controls><button data-tour-toggle></button><input type="range" min="0"></div>
    <div><strong data-tour-caption></strong><span data-narration></span></div>`
  document.body.append(root)
  const calls: Array<{ path: string; at: string | null; marked: boolean; credentials?: RequestCredentials }> = []
  vi.stubGlobal('fetch', async (url: URL, init: RequestInit) => {
    const path = url.pathname.split('/').at(-1)!
    const token = new Headers(init.headers).get('X-Observer-Access')
    const q = url.searchParams
    calls.push({ path, at: q.get('atMs'), marked: !!token, credentials: init.credentials })
    const response = await intercept?.(path, q)
    if (response) return response
    const [status, data] = sample('guess', path, q, token)
    return Response.json(data, { status: Number(status) })
  })
  dispose = mountObserver(root)
  const slider = root.querySelector('input')!
  const toggle = root.querySelector<HTMLButtonElement>('[data-tour-toggle]')!
  function seek(ms: number) {
    slider.value = String(ms)
    slider.dispatchEvent(new Event('input'))
  }
  return { calls, root, slider, toggle, seek }
}

it('permits a paused seek before the first response and ignores that response when it arrives', async () => {
  const gate = Promise.withResolvers<void>()
  const { root, slider, toggle, seek, calls } = viewer(async (_, q) => {
    if (q.get('atMs') === '0') await gate.promise
    return undefined
  })
  await vi.waitFor(() => expect(slider.max).toBe('40000'))
  toggle.click()
  seek(10000)
  await vi.waitFor(() => expect(root.textContent).toContain('答案是蜡烛'))
  seek(9999)
  expect(root.textContent).not.toContain('蜡烛')
  gate.resolve()
  await vi.waitFor(() => expect(root.textContent).toContain('越烧越短'))
  expect(slider.value).toBe('9999')
  expect(calls.filter((c) => c.path === 'frame').map((c) => c.at)).toEqual(['0', '10000', '9999'])
})

it('isolates the live view, restores the original window, and never requests the endpoint frame', async () => {
  const { root, seek, calls } = viewer()
  await vi.waitFor(() => expect(root.textContent).toContain('看图猜一猜'))
  seek(40000)
  await vi.waitFor(() => expect(root.textContent).toContain('校园里静悄悄的'))
  window.dispatchEvent(new Event('offline'))
  expect(root.textContent).not.toContain('静悄悄')
  window.dispatchEvent(new Event('online'))
  await vi.waitFor(() => expect(root.textContent).toContain('校园里静悄悄的'))
  expect(calls.map((c) => [c.path, c.marked])).toEqual([
    ['current', false],
    ['frame', true],
    ['environment', false],
    ['current', true],
    ['environment', false],
  ])
  expect(calls.every((c) => c.credentials === 'omit')).toBe(true)
})

it('does not advance a paused viewer until they choose to continue after withdrawal', async () => {
  const { root, slider, toggle, seek, calls } = viewer(async (_, q) =>
    q.get('atMs') === '7000'
      ? Response.json({ error: { code: 'CONTENT_UNAVAILABLE', nextMs: 20000 } }, { status: 410 })
      : undefined,
  )
  await vi.waitFor(() => expect(root.textContent).toContain('看图猜一猜'))
  toggle.click()
  seek(7000)
  await vi.waitFor(() => expect(root.textContent).toContain('已不可用'))
  expect(root.querySelector('[data-art] svg')).toBeNull()
  expect(slider.value).toBe('7000')
  toggle.click()
  await vi.waitFor(() => expect(root.textContent).toContain('看图猜一猜'))
  expect(calls.at(-1)?.at).toBe('20000')
})
