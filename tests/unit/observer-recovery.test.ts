// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest'
import { mountObserver } from '../../src/lib/observer/player'
import { sample } from '../../scripts/mock-observer.mjs'

let dispose: (() => void) | undefined
afterEach(() => {
  dispose?.()
  document.body.replaceChildren()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const get = (key: string) => document.querySelector<HTMLElement>(`[data-${key}]`)!
function start(mode: string, change: (data: any) => void = () => {}) {
  document.body.innerHTML = `<div><div data-landscape></div><div data-art hidden></div><div data-skeleton></div></div>
 <p data-message></p><button data-retry hidden></button><button data-enter></button>
 <span data-kind></span><span data-date></span><span data-time></span><a data-tour-enroll></a>
 <div data-controls><button data-tour-toggle></button><input type="range"></div>
 <p><span data-tour-caption></span><span data-narration></span></p>`
  const calls: string[] = []
  vi.stubGlobal(
    'Image',
    class {
      naturalWidth = 1664
      naturalHeight = 1040
      src = ''
      async decode() {
        if (this.src.endsWith('/plaza.webp')) throw Error('missing')
      }
    },
  )
  vi.stubGlobal('fetch', async (url: URL, init: RequestInit) => {
    const route = url.pathname.split('/').pop()!
    const access = new Headers(init.headers).get('X-Observer-Access')
    const query = url.searchParams
    const [status, data] = sample(mode, route, query, access)
    calls.push(route + (query.get('atMs') ?? '') + (access ? ' authenticated' : ''))
    if (route === 'frame') change(data)
    return Response.json(data, { status: Number(status) })
  })
  dispose = mountObserver(document.body)
  const range = document.querySelector('input')!
  return {
    calls,
    range,
    seek: (at: number) => {
      range.value = String(at)
      range.dispatchEvent(new Event('input'))
    },
  }
}

it.each(['day', 'guess'])('keeps seeking after a broken first %s frame and rechecks the window', async (mode) => {
  const { range, calls, seek } = start(mode, (d) => {
    if (mode === 'guess' && d.startMs === 0) d.art.rows = d.art.rows.slice(1)
  })
  await vi.waitFor(() => expect(get('retry').hidden).toBe(false))
  expect(get('landscape').childElementCount).toBe(0)
  expect(get('art').hidden).toBe(true)
  expect(get('tour-caption').textContent).toBe('')
  expect(get('message').textContent).toContain('可拖动进度条或重试')
  expect(get('message').textContent).not.toMatch(/看其他片段|可回看/)
  expect(range.disabled).toBe(false)
  seek(6000)
  await vi.waitFor(() => expect(get('tour-caption').textContent).toBe(mode === 'day' ? '图书馆' : '一条线索'))
  expect(calls.slice(-2)).toEqual(['current authenticated', 'frame6000 authenticated'])
})

it('updates the date and pixels together on an authorized change within a canvas group', async () => {
  const { seek } = start('guess', (d) => {
    if (d.startMs === 5000) {
      d.art.createdOn = '2026-11-12'
      d.art.rows = Array.from({ length: 16 }, () => Array(16).fill('#123456'))
    }
  })
  await vi.waitFor(() => expect(get('date').textContent).toContain('11-10'))
  seek(4930)
  await vi.waitFor(() => expect(get('tour-caption').textContent).toBe('一条线索'))
  expect(get('date').textContent).toContain('11-12')
  expect(get('art').querySelector('rect')?.getAttribute('fill')).toBe('#123456')
})

it('reveals an answer even when its characters occur in other words, then clears it when seeking back', async () => {
  const { seek } = start('guess', (d) => {
    if (d.art.phase === 'reveal') {
      d.art.answer = '马'
      d.caption = '现在马上揭晓'
      d.narration = '马上看看结果。'
    }
  })
  await vi.waitFor(() => expect(get('tour-caption').textContent).toBe('看图猜一猜'))
  seek(11000)
  await vi.waitFor(() => expect(get('tour-caption').textContent).toContain('现在马上揭晓'))
  expect(get('tour-caption').parentElement!.textContent).toContain('答案是马')
  seek(5000)
  expect(document.body.textContent).not.toContain('答案是马')
  await vi.waitFor(() => expect(get('tour-caption').textContent).toBe('一条线索'))
  expect(document.body.innerHTML).not.toContain('答案是马')
})

it.each([
  ['小船', '小船', '答案是小船', ''],
  ['小船', '河上的小船', '答案是小船', '河上的小船'],
  ['看看河面', '小船', '答案是小船。看看河面', ''],
  ['答案是小船。', '小船', '答案是小船。', ''],
])(
  'announces the reveal once with caption %s and commentary %s',
  async (title, words, expectedTitle, expectedWords) => {
    const { seek } = start('guess', (d) => {
      if (d.art.phase === 'reveal') {
        d.art.answer = '小船'
        d.caption = title
        d.narration = words
      }
    })
    await vi.waitFor(() => expect(get('tour-caption').textContent).toBe('看图猜一猜'))
    seek(30000)
    await vi.waitFor(() => expect(get('tour-caption').textContent).toContain('答案是小船'))
    expect(get('tour-caption').textContent).toBe(expectedTitle)
    expect(get('narration').textContent).toBe(expectedWords)
    seek(0)
    expect(document.body.textContent).not.toContain('小船')
    await vi.waitFor(() => expect(get('tour-caption').textContent).toBe('看图猜一猜'))
    expect(document.body.innerHTML).not.toContain('小船')
  },
)
