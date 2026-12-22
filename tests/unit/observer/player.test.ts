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
    <div data-message></div><button data-retry hidden></button><a data-enter hidden></a></section>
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
  const { root, seek, calls, toggle } = viewer()
  await vi.waitFor(() => expect(root.textContent).toContain('看图猜一猜'))
  seek(40000)
  await vi.waitFor(() => expect(root.textContent).toContain('校园里静悄悄的'))
  expect(root.querySelector('[data-narration]')?.textContent).toBe('')
  expect(toggle.title).toBe('')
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

const unavailable = () => Response.json({ error: { code: 'CONTENT_UNAVAILABLE', nextMs: null } }, { status: 410 })

it('identifies an empty program only when current reports one', async () => {
  const { root, calls } = viewer(async (path, q) => {
    if (path === 'current') return Response.json(sample('empty', path, q, null)[1])
  })
  await vi.waitFor(() => expect(root.textContent).toContain('校园里静悄悄的'))
  expect(root.querySelector('[data-narration]')?.textContent).toBe('暂无合适的节目。')
  expect(root.querySelector<HTMLElement>('[data-controls]')!.hidden).toBe(true)
  expect(calls.map((c) => c.path)).toEqual(['current', 'environment'])
})

it.each(['all drawings', 'single private segment'])('does not promise replay after losing %s', async (loss) => {
  const { root, slider, toggle, calls } = viewer(async (path, q) => {
    if (path === 'current' && loss === 'single private segment') {
      const [, day] = sample('day', path, q, null)
      return Response.json({ ...day, segments: day.segments.slice(0, 1), durationMs: 5000 })
    }
    if (path === 'frame') return unavailable()
  })
  await vi.waitFor(() => expect(root.textContent).toContain('校园里静悄悄的'))
  expect(calls.map((c) => c.path)).toEqual(['current', 'frame', 'environment'])
  expect(slider.disabled).toBe(false)
  expect(slider.value).toBe(slider.max)
  expect(root.querySelector('[data-art] svg')).toBeNull()
  expect(root.querySelector('[data-narration]')?.textContent).toBe('')
  expect(toggle.title).toBe('')
})

it('checks earlier frames again when nothing follows a withdrawn last drawing', async () => {
  const { root, slider, seek, calls } = viewer(async (path, q) => {
    if (path === 'frame' && Number(q.get('atMs')) >= 20000) return unavailable()
  })
  await vi.waitFor(() => expect(root.textContent).toContain('看图猜一猜'))
  seek(21000)
  await vi.waitFor(() => expect(root.textContent).toContain('校园里静悄悄的'))
  expect(root.textContent).not.toMatch(/回看|暂无合适的节目/)
  expect(slider.disabled).toBe(false)
  seek(0)
  await vi.waitFor(() => expect(root.textContent).toContain('看图猜一猜'))
  expect(calls.filter((c) => c.path === 'frame').map((c) => c.at)).toEqual(['0', '21000', '0'])
  expect(calls.at(-1)?.marked).toBe(true)
})

it.each([
  [410, { code: 'CONTENT_UNAVAILABLE' }, '节目资料不完整'],
  [410, { code: 'CONTENT_UNAVAILABLE', nextMs: -1 }, '节目资料不完整'],
  [503, { code: 'POLICY_UNKNOWN' }, '暂时无法确认公开权限'],
] as const)('does not infer the end from %i %o', async (status, error, message) => {
  const { root, calls } = viewer(async (path) => (path === 'frame' ? Response.json({ error }, { status }) : undefined))
  await vi.waitFor(() => expect(root.textContent).toContain(message))
  expect(calls.map((c) => c.path)).toEqual(['current', 'frame'])
  expect(root.querySelector<HTMLElement>('[data-retry]')!.hidden).toBe(false)
})

it('keeps a temporary gap distinct from an empty program and retries from zero', async () => {
  let gap = true
  const { root, calls } = viewer(async (path) => {
    if (path === 'current' && gap) return Response.json({ error: { code: 'PROGRAM_UNAVAILABLE' } }, { status: 503 })
  })
  await vi.waitFor(() => expect(root.textContent).toContain('暂时读不到节目，请稍后重试。'))
  expect(root.querySelector<HTMLElement>('[data-controls]')!.hidden).toBe(true)
  expect(root.querySelector('[data-landscape]')?.childElementCount).toBe(0)
  expect(root.querySelector<HTMLElement>('[data-enter]')!.hidden).toBe(true)
  expect(calls.map((c) => c.path)).toEqual(['current'])
  const retry = root.querySelector<HTMLButtonElement>('[data-retry]')!
  expect(retry.hidden).toBe(false)
  gap = false
  retry.click()
  await vi.waitFor(() => expect(root.textContent).toContain('看图猜一猜'))
  expect(calls.map((c) => [c.path, c.at])).toEqual([
    ['current', null],
    ['current', null],
    ['frame', '0'],
  ])
  expect(root.textContent).not.toContain('暂时读不到节目')
})

it.each([
  [409, 'REVISION_CHANGED'],
  [410, 'EPISODE_EXPIRED'],
] as const)('clears the old window and requires re-entry on %i', async (status, code) => {
  const { root, calls, seek, toggle } = viewer(async (path, q) => {
    if (path === 'current' && q.has('episodeId')) return Response.json({ error: { code } }, { status })
  })
  await vi.waitFor(() => expect(root.textContent).toContain('看图猜一猜'))
  toggle.click()
  seek(11000)
  await vi.waitFor(() => expect(root.textContent).toContain('答案是蜡烛'))
  window.dispatchEvent(new Event('offline'))
  window.dispatchEvent(new Event('online'))
  await vi.waitFor(() => expect(root.textContent).toContain('请重新进入'))
  expect(root.textContent).not.toContain('蜡烛')
  expect(root.querySelector('[data-art] svg')).toBeNull()
  expect(root.querySelector<HTMLElement>('[data-controls]')!.hidden).toBe(true)
  expect(root.querySelector<HTMLElement>('[data-enter]')!.hidden).toBe(false)
  window.dispatchEvent(new Event('online'))
  expect(calls.filter((c) => c.path === 'current').map((c) => c.marked)).toEqual([false, true])
  expect(calls.at(-1)?.path).toBe('current')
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
