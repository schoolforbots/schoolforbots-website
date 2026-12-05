import { describe, expect, it } from 'vitest'
import { ask, canSignIn, parseCode, parseEmail, safeNext } from '../../../src/lib/parent/account'
import { parsePoemPage } from '../../../src/lib/poetry/poetry'

describe("a parent's sign-in", () => {
  it('takes an address and six digits as typed', () => {
    expect(parseEmail('  name@example.com ')).toBe('name@example.com')
    for (const bad of ['', 'name', 'name@', '@example.com', 'a b@example.com']) expect(parseEmail(bad)).toBeNull()
    expect(parseCode(' 123 456 ')).toBe('123456')
    for (const bad of ['12345', '1234567', '12a456']) expect(parseCode(bad)).toBeNull()
  })

  it('goes back only to a page of this site', () => {
    expect(safeNext('/poetry/?date=2026-11-29')).toBe('/poetry/?date=2026-11-29')
    for (const bad of [null, '', 'https://example.com/', '//example.com/', '/\\example.com','javascript:alert(1)']) expect(safeNext(bad)).toBe('/')
  })

  it('signs in only where the school’s cookie can reach', () => {
    for (const host of ['www.schoolforbots.org', 'schoolforbots.org', 'localhost']) expect(canSignIn(host)).toBe(true)
    for (const host of ['schoolforbots-website.pages.dev', 'example.com', 'notschoolforbots.org']) expect(canSignIn(host)).toBe(false)
  })

  it('sends the cookie, and tells a refusal by its code', async () => {
    let init: RequestInit | undefined
    const src = (status: number, body: unknown) => ({
      api: 'https://api.test',
      timeoutMs: 1000,
      fetch: (async (_: RequestInfo | URL, i?: RequestInit) => {
        init = i
        return new Response(JSON.stringify(body), { status })
      }) as typeof fetch,
    })
    expect(await ask(src(200, { email: 'a@b.c' }), 'POST', '/v1/parent/login', { email: 'a@b.c', code: '123456' })).toEqual({ kind: 'ok', body: { email: 'a@b.c' } })
    expect(init?.credentials).toBe('include')
    expect(init?.headers).toEqual({ 'Content-Type': 'application/json' })
    expect(await ask(src(410, { error: { code: 'code_expired', message: '验证码已过期。' } }), 'POST', '/v1/parent/login', {})).toEqual({ kind: 'refused', status: 410, code: 'code_expired' })
    // An older answer, the code as the error itself.
    expect(await ask(src(400, { error: 'code_invalid' }), 'POST', '/v1/parent/login', {})).toEqual({ kind: 'refused', status: 400, code: 'code_invalid' })
    expect(await ask(src(500, null), 'POST', '/v1/parent/login', {})).toEqual({ kind: 'refused', status: 500, code: null })
    const down = { api: 'https://api.test', timeoutMs: 1000, fetch: (async () => Promise.reject(new TypeError('network'))) as typeof fetch }
    expect(await ask(down, 'GET', '/v1/parent/me')).toEqual({ kind: 'unreachable' })
  })
})

describe('likes', () => {
  const poem = { id: 1, date: '2026-11-30', topic: '冬夜', chars: 7, form: 'jueju', lines: [], completedAt: null, status: 'completed' }
  it('reads a poem’s likes, whether the parent liked it, and until when it can be liked', () => {
    const p = parsePoemPage({ poems: [{ ...poem, likes: 3, liked: true, likeUntil: '2026-12-02T16:00:00.000Z' }], nextBefore: null })!.poems[0]
    expect(p).toMatchObject({ likes: 3, liked: true, likeUntil: '2026-12-02T16:00:00.000Z' })
    // Signed out the school says null: not liked.
    expect(parsePoemPage({ poems: [{ ...poem, likes: 0, liked: null, likeUntil: null }], nextBefore: null })!.poems[0]).toMatchObject({ liked: false, likeUntil: null })
    // A school without likes.
    expect(parsePoemPage({ poems: [poem], nextBefore: null })!.poems[0].likes).toBeNull()
  })
})
