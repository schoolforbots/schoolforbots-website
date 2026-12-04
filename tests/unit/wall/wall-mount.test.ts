// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mountWallPage, wallShapes } from '../../../src/lib/wall/wall-mount'
import { segmented } from '../../../src/lib/ui/segmented'
import { skeleton } from '../../../src/lib/ui/skeleton'
import { WALLS } from '../../../src/lib/wall/wall'

/*
 * The wall page puts up the placeholder only when the reader waits: the page has its own until the first answer, and
 * another wall chosen brings it back only if the answer is slow (whileLoading).
 */
describe('the wall page while it reads', () => {
  let answers: ((r: Response) => void)[]

  beforeEach(() => {
    vi.useFakeTimers()
    answers = []
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise<Response>((r) => answers.push(r))),
    )
    const root = document.createElement('div')
    root.dataset.wallPage = ''
    const walls = segmented({ label: '选一张墙', options: WALLS.map((w) => ({ value: w.id, label: w.name })), value: 'school' })
    walls.dataset.walls = ''
    const body = document.createElement('div')
    body.dataset.body = ''
    // As WallBoard.astro renders it.
    body.append(skeleton(wallShapes()))
    root.append(walls, body)
    document.body.replaceChildren(root)
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  const body = () => document.querySelector<HTMLElement>('[data-body]')!
  const choose = (id: string) => document.querySelector<HTMLButtonElement>(`[data-walls] [data-value="${id}"]`)!.click()
  const closed = () => new Response('{}', { status: 404 })

  it('keeps the page’s placeholder until the first answer, then shows it', async () => {
    mountWallPage()
    expect(body().querySelector('.ui-skeleton')).not.toBeNull()
    answers.shift()!(closed())
    await vi.runAllTimersAsync()
    expect(body().querySelector('.ui-skeleton')).toBeNull()
    expect(body().textContent).toContain('留言墙还没有开放')
  })

  it('another wall answering quickly shows no placeholder; a slow one does, until it answers', async () => {
    mountWallPage()
    answers.shift()!(closed())
    await vi.runAllTimersAsync()

    choose('junior')
    await vi.advanceTimersByTimeAsync(50)
    answers.shift()!(closed())
    await vi.advanceTimersByTimeAsync(0)
    expect(body().querySelector('.ui-skeleton')).toBeNull()
    await vi.runAllTimersAsync()
    expect(body().querySelector('.ui-skeleton')).toBeNull()

    choose('senior')
    await vi.advanceTimersByTimeAsync(400)
    expect(body().querySelector('.ui-skeleton')).not.toBeNull()
    expect(body().querySelector('.ui-skeleton .sr-only')?.textContent).toBe('正在读取留言墙')
    answers.shift()!(closed())
    await vi.runAllTimersAsync()
    expect(body().querySelector('.ui-skeleton')).toBeNull()
  })

  it('a wall chosen while another is read wins, and no placeholder is left behind', async () => {
    mountWallPage()
    answers.shift()!(closed())
    await vi.runAllTimersAsync()
    choose('junior')
    await vi.advanceTimersByTimeAsync(50)
    choose('senior')
    // The second answers at once; the first, later.
    answers[1]!(closed())
    await vi.runAllTimersAsync()
    answers[0]!(new Response('oops', { status: 500 }))
    await vi.runAllTimersAsync()
    expect(body().querySelector('.ui-skeleton')).toBeNull()
    expect(body().textContent).toContain('留言墙还没有开放')
  })
})
