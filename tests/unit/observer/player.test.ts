// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest'
import { sample } from '../../../scripts/mock-observer.mjs'
import { mountObserver } from '../../../src/lib/observer/player'
import { landscape } from '../../../src/lib/observer/scene'

vi.mock('../../../src/lib/observer/scene', () => ({
  landscape: vi.fn(async () => document.createElement('div')),
}))

let dispose: (() => void) | undefined
afterEach(() => {
  dispose?.()
  vi.useRealTimers()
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
  expect(toggle.textContent).toContain('已结束')
  expect(root.textContent).not.toMatch(/不可用|可回看/)
  expect(root.querySelector('input')!.disabled).toBe(false)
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

it.each([
  ['same segment', 7000, 7200, false],
  ['another segment', 7000, 11000, false],
  ['backward seek', 11000, 7000, false],
  ['pending decode', 7000, 11000, true],
] as const)('honours a late refusal for the same drawing (%s)', async (_, from, to, decoding) => {
  const late = Promise.withResolvers<Response>()
  const decode = Promise.withResolvers<SVGSVGElement>()
  const started = Promise.withResolvers<void>()
  const { root, slider, toggle, seek, calls } = viewer(async (_, q) => {
    if (q.get('atMs') === String(from)) return late.promise
  })
  await vi.waitFor(() => expect(root.textContent).toContain('看图猜一猜'))
  toggle.click()
  seek(from)
  if (decoding) {
    vi.mocked(landscape).mockImplementationOnce(() => {
      started.resolve()
      return decode.promise
    })
  }
  seek(to)
  if (decoding) await started.promise
  else await vi.waitFor(() => expect(root.textContent).toContain(to === 11000 ? '蜡烛' : '越烧越短'))
  late.resolve(Response.json({ error: { code: 'CONTENT_UNAVAILABLE', nextMs: 20000 } }, { status: 410 }))
  await vi.waitFor(() => expect(root.textContent).toContain('已不可用'))
  decode.resolve(document.createElementNS('http://www.w3.org/2000/svg', 'svg'))
  await new Promise((resolve) => setTimeout(resolve, 0))
  expect(root.querySelector('[data-art] svg')).toBeNull()
  expect(root.querySelector('[data-landscape]')?.childElementCount).toBe(0)
  expect(root.textContent).not.toMatch(/蜡烛|越烧越短|一条线索|揭晓|创作于|记录于/)
  expect(slider.value).toBe(String(to))
  expect(slider.disabled).toBe(false)
  expect(calls.map((c) => c.at)).toEqual([null, '0', String(from), String(to)])
})

it('blocks a late success whose verified bounds include an earlier ungrouped refusal', async () => {
  const late = Promise.withResolvers<Response>()
  const answer = Promise.withResolvers<void>()
  const { root, slider, calls, seek } = viewer(async (_, q) => {
    if (q.get('atMs') === '0') return late.promise
    if (q.get('atMs') === '11000') await answer.promise
  })
  await vi.waitFor(() => expect(slider.max).toBe('40000'))
  seek(11000)
  late.resolve(unavailable())
  await new Promise((resolve) => setTimeout(resolve, 0))
  answer.resolve()
  await vi.waitFor(() => expect(root.textContent).toContain('已不可用'))
  expect(slider.value).toBe('11000')
  expect(slider.disabled).toBe(false)
  expect(root.textContent).not.toMatch(/蜡烛|本期暂无/)
  expect(root.querySelector('[data-art] svg')).toBeNull()
  expect(calls.map((c) => c.at)).toEqual([null, '0', '11000'])
})

it('applies a late canvas denial to its original drawing without navigating the new position', async () => {
  vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout'] })
  const canvas = Promise.withResolvers<Response>()
  const { root, seek, toggle, calls, slider } = viewer(async (path) => {
    if (path === 'canvas-validity') return canvas.promise
  })
  await vi.advanceTimersByTimeAsync(0)
  toggle.click()
  seek(0)
  await vi.advanceTimersByTimeAsync(1200)
  expect(calls.some((c) => c.path === 'canvas-validity')).toBe(true)
  seek(11000)
  await vi.advanceTimersByTimeAsync(0)
  expect(root.textContent).toContain('答案是蜡烛')
  canvas.resolve(unavailable())
  await vi.advanceTimersByTimeAsync(0)
  expect(root.textContent).not.toMatch(/蜡烛|本期暂无/)
  expect(root.querySelector('[data-art] svg')).toBeNull()
  expect(slider.value).toBe('11000')
  expect(slider.disabled).toBe(false)
  expect(calls.at(-1)?.at).toBe('11000')
})

it('does not turn a current canvas-only refusal at zero into an episode-wide verdict', async () => {
  vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout'] })
  const { root, seek, toggle, slider } = viewer(async (path) => {
    if (path === 'canvas-validity') return unavailable()
  })
  await vi.advanceTimersByTimeAsync(0)
  toggle.click()
  seek(0)
  await vi.advanceTimersByTimeAsync(1200)
  expect(root.textContent).toContain('已不可用')
  expect(slider.disabled).toBe(false)
  toggle.click()
  await vi.advanceTimersByTimeAsync(0)
  expect(root.textContent).toContain('所选片段不可用')
  expect(root.textContent).not.toContain('本期暂无')
})

it('keeps a paused refusal at zero in place through reconnect until the viewer continues', async () => {
  const gate = Promise.withResolvers<Response>()
  const { root, toggle, calls, slider } = viewer(async (path) => {
    if (path === 'frame') return gate.promise
  })
  await vi.waitFor(() => expect(calls.length).toBe(2))
  toggle.click()
  gate.resolve(unavailable())
  await vi.waitFor(() => expect(root.textContent).toContain('本期暂无可回看内容'))
  expect(slider.value).toBe('0')
  expect(slider.disabled).toBe(true)
  window.dispatchEvent(new Event('offline'))
  window.dispatchEvent(new Event('online'))
  await vi.waitFor(() => expect(toggle.disabled).toBe(false))
  expect(calls.map((c) => c.path)).toEqual(['current', 'frame', 'current'])
  toggle.click()
  await vi.waitFor(() => expect(root.textContent).toContain('校园里静悄悄的'))
  expect(root.textContent).toContain('本期暂无可回看内容')
  expect(calls.at(-1)?.path).toBe('environment')
})

it('does not apply a prior viewer’s late refusal to a newly opened window', async () => {
  const gate = Promise.withResolvers<Response>()
  const old = viewer(async (path) => (path === 'frame' ? gate.promise : undefined))
  await vi.waitFor(() => expect(old.calls.length).toBe(2))
  dispose?.()
  const fresh = viewer()
  await vi.waitFor(() => expect(fresh.root.textContent).toContain('看图猜一猜'))
  gate.resolve(unavailable())
  await new Promise((resolve) => setTimeout(resolve, 0))
  expect(fresh.root.textContent).toContain('看图猜一猜')
  expect(fresh.root.querySelector('[data-art] svg')).not.toBeNull()
  expect(old.root.textContent).not.toContain('已不可用')
})

it('keeps another drawing visible and does not follow an old refusal when seeking back', async () => {
  const late = Promise.withResolvers<Response>()
  const { root, seek, toggle, calls } = viewer(async (_, q) => {
    if (q.get('atMs') === '7000') return late.promise
    if (q.get('atMs') === '10000') return unavailable()
  })
  await vi.waitFor(() => expect(root.textContent).toContain('看图猜一猜'))
  toggle.click()
  seek(7000)
  seek(31000)
  await vi.waitFor(() => expect(root.textContent).toContain('答案是太阳'))
  late.resolve(Response.json({ error: { code: 'CONTENT_UNAVAILABLE', nextMs: 20000 } }, { status: 410 }))
  await new Promise((resolve) => setTimeout(resolve, 0))
  expect(root.textContent).toContain('答案是太阳')
  seek(10000)
  await vi.waitFor(() => expect(root.textContent).toContain('已不可用'))
  expect(calls.at(-1)?.at).toBe('10000')
  toggle.click()
  await vi.waitFor(() => expect(root.textContent).toContain('校园里静悄悄的'))
})

it('identifies an empty program only when current reports one', async () => {
  const { root, calls } = viewer(async (path, q) => {
    if (path === 'current') return Response.json(sample('empty', path, q, null)[1])
  })
  await vi.waitFor(() => expect(root.textContent).toContain('校园里静悄悄的'))
  expect(root.querySelector('[data-narration]')?.textContent).toBe('暂无合适的节目。')
  expect(root.querySelector<HTMLElement>('[data-controls]')!.hidden).toBe(true)
  expect(calls.map((c) => c.path)).toEqual(['current', 'environment'])
})

it.each(['all drawings', 'single private segment'])(
  'explains why replay is unavailable after losing %s',
  async (loss) => {
    const { root, slider, toggle, calls, seek } = viewer(async (path, q) => {
      if (path === 'current' && loss === 'single private segment') {
        const [, day] = sample('day', path, q, null)
        return Response.json({ ...day, segments: day.segments.slice(0, 1), durationMs: 5000 })
      }
      if (path === 'frame') return unavailable()
    })
    await vi.waitFor(() => expect(root.textContent).toContain('校园里静悄悄的'))
    expect(calls.map((c) => c.path)).toEqual(['current', 'frame', 'environment'])
    expect(slider.disabled).toBe(true)
    expect(root.querySelector<HTMLElement>('[data-controls]')!.hidden).toBe(true)
    expect(root.querySelector('[role=status]')?.textContent).toBe('本期暂无可回看内容。')
    expect(root.textContent).not.toMatch(/拖动进度条|暂无合适的节目/)
    seek(0)
    expect(calls.map((c) => c.path)).toEqual(['current', 'frame', 'environment'])
    expect(slider.value).toBe(slider.max)
    expect(root.querySelector('[data-art] svg')).toBeNull()
    expect(root.querySelector('[data-narration]')?.textContent).toBe('')
    expect(toggle.title).toBe('')
  },
)

it('moves focus off the retired scrubber and keeps the explanation through a live retry', async () => {
  let revoked = false
  let down = false
  const { root, slider, seek, calls } = viewer(async (path) => {
    if (revoked && path === 'frame') return unavailable()
    if (down && path === 'environment') return Response.json({ error: { code: 'SOURCE_DOWN' } }, { status: 503 })
  })
  await vi.waitFor(() => expect(root.textContent).toContain('看图猜一猜'))
  slider.focus()
  revoked = down = true
  seek(0)
  await vi.waitFor(() => expect(root.textContent).toContain('暂时连不上校园现场'))
  expect(document.activeElement?.textContent).toBe('本期暂无可回看内容。')
  down = false
  root.querySelector<HTMLButtonElement>('[data-retry]')!.click()
  await vi.waitFor(() => expect(root.textContent).toContain('校园里静悄悄的'))
  expect(root.textContent).toContain('本期暂无可回看内容。')
  expect(calls.slice(-2).map((c) => [c.path, c.marked])).toEqual([
    ['current', true],
    ['environment', false],
  ])
})

it('distinguishes a refused nonzero frame of the first drawing from proof at zero', async () => {
  const { root, slider, seek } = viewer(async (_, q) => (q.get('atMs') === '7000' ? unavailable() : undefined))
  await vi.waitFor(() => expect(root.textContent).toContain('看图猜一猜'))
  seek(7000)
  await vi.waitFor(() => expect(root.textContent).toContain('校园里静悄悄的'))
  expect(root.textContent).toContain('所选片段不可用')
  expect(root.textContent).not.toContain('本期暂无')
  expect(slider.disabled).toBe(false)
})

it('rechecks a valid next position without declaring the episode unavailable', async () => {
  const { calls, root, slider } = viewer(async (_, q) =>
    q.get('atMs') === '0'
      ? Response.json({ error: { code: 'CONTENT_UNAVAILABLE', nextMs: 20000 } }, { status: 410 })
      : undefined,
  )
  await vi.waitFor(() => expect(root.textContent).toContain('看图猜一猜'))
  expect(calls.map((c) => c.at)).toEqual([null, '0', '20000'])
  expect(root.textContent).toContain('所选片段不可用')
  expect(root.textContent).not.toContain('本期暂无')
  expect(slider.disabled).toBe(false)
})

it('checks earlier frames again when nothing follows a withdrawn last drawing', async () => {
  const { root, slider, seek, calls } = viewer(async (path, q) => {
    if (path === 'frame' && Number(q.get('atMs')) >= 20000) return unavailable()
  })
  await vi.waitFor(() => expect(root.textContent).toContain('看图猜一猜'))
  seek(21000)
  await vi.waitFor(() => expect(root.textContent).toContain('校园里静悄悄的'))
  expect(root.textContent).not.toMatch(/回看|暂无合适的节目/)
  expect(root.textContent).toContain('所选片段不可用')
  expect(slider.disabled).toBe(false)
  seek(0)
  await vi.waitFor(() => expect(root.textContent).toContain('看图猜一猜'))
  expect(root.textContent).not.toContain('所选片段不可用')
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
  expect(root.textContent).not.toMatch(/本期暂无|所选片段不可用/)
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
