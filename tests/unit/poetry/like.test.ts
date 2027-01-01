// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { likeButton } from '../../../src/lib/poetry/poetry-mount'
import { likeCount } from '../../../src/lib/parent/like'

const failure = (code: string, message = '') => ({ error: { code, message } })
const poem = { id: 7, likes: 2, liked: false, likeUntil: new Date(Date.now() + 86_400_000).toISOString() }

/** A signed-in parent's like button, with the school answering `status` and `body`. */
function liking(status: number, body: unknown) {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status })))
  const wrap = likeButton(poem, { signedIn: true, canSignIn: true })!
  document.body.replaceChildren(wrap)
  const button = wrap.querySelector<HTMLButtonElement>('button.like')!
  const note = wrap.querySelector<HTMLElement>('.like-note')!
  button.click()
  return { button, note }
}

describe('liking a poem', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('past its days to be liked (409 like_closed): back to the count before, greyed, and says so', async () => {
    const { button, note } = liking(409, failure('like_closed', '已经过了点赞的时间。'))
    await vi.waitFor(() => expect(note.hidden).toBe(false))
    expect(note.textContent).toBe('这首诗的 3 天点赞期已过，不能再点赞或取消赞。已有的赞会保留。')
    expect(button.disabled).toBe(true)
    expect(button.getAttribute('aria-pressed')).toBe('false')
    expect(button.textContent).toContain('2')
  })

  it('any other refusal: try again later, and the button stays usable', async () => {
    const { button, note } = liking(500, failure('internal_error'))
    await vi.waitFor(() => expect(note.hidden).toBe(false))
    expect(note.textContent).toBe('没有点上，过一会儿再试。')
    expect(button.disabled).toBe(false)
  })
})

describe('the count on a like button', () => {
  it('up to 999 in full, then 999+; screen readers hear the number', () => {
    expect([0, 1, 12, 999, 1000, 1234].map(likeCount)).toEqual(['0', '1', '12', '999', '999+', '999+'])
    const wrap = likeButton({ ...poem, likes: 1234 }, { signedIn: false, canSignIn: false })!
    const button = wrap.querySelector('button.like')!
    expect(button.querySelector('.like-count')?.textContent).toBe('999+')
    expect(button.getAttribute('aria-label')).toBe('点赞，1234 个赞')
  })
})
