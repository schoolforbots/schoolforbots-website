// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Account, Sources } from '../../../src/lib/parent/account'

type Reply = [number, unknown] | 'lost'
const asked: string[] = []
let replies: Record<string, Reply> = {}
const src: Sources = {
  api: 'https://api.test',
  timeoutMs: 1000,
  fetch: (async (input: RequestInfo | URL) => {
    const path = new URL(String(input)).pathname
    asked.push(path)
    const r = replies[path] ?? [404, null]
    if (r === 'lost') throw new TypeError('network')
    return new Response(r[0] === 204 ? null : JSON.stringify(r[1]), { status: r[0] })
  }) as typeof fetch,
}
const me = '/v1/parent/me'
const inn = (questionnaire?: unknown): Reply => [200, { email: 'a@example.com', children: [], ...(questionnaire === undefined ? {} : { questionnaire }) }]
const out = (questionnaire?: unknown): Reply => [401, { error: { code: 'not_logged_in', message: '', ...(questionnaire === undefined ? {} : { questionnaire }) } }]

/** The module afresh: it keeps the page's account. */
const load = async () => {
  vi.resetModules()
  return import('../../../src/lib/parent/account')
}

beforeEach(() => {
  asked.length = 0
  replies = {}
  sessionStorage.clear()
})
afterEach(() => vi.useRealTimers())

describe('whether the questionnaire is open, with who is signed in', () => {
  it.each<[string, Reply, Account]>([
    ['signed in, open', inn({ open: true }), { signedIn: true, email: 'a@example.com', children: [], questionnaire: true }],
    ['signed in, closed', inn({ open: false }), { signedIn: true, email: 'a@example.com', children: [] }],
    ['signed in, a school before it', inn(), { signedIn: true, email: 'a@example.com', children: [] }],
    ['signed in, said some other way', inn({ open: 'yes' }), { signedIn: true, email: 'a@example.com', children: [] }],
    ['signed out, open', out({ open: true }), { signedIn: false, questionnaire: true }],
    ['signed out, a school before it', out(), { signedIn: false }],
    ['asked too often', [429, { error: { code: 'rate_limited' } }], { signedIn: false, unreachable: true, limited: true }],
    ['no answer', 'lost', { signedIn: false, unreachable: true }],
  ])('%s', async (_, reply, is) => {
    replies[me] = reply
    const { account } = await load()
    expect(await account(src)).toEqual(is)
  })
})

describe('what the page knows of who is signed in', () => {
  it('asks once for parts of the page asking together, afresh too, and tells every one watching', async () => {
    replies[me] = inn({ open: true })
    const { account, watchAccount } = await load()
    const told: boolean[] = []
    watchAccount((a) => told.push(a.signedIn))
    watchAccount((a) => told.push(a.signedIn))
    await Promise.all([account(src), account(src), account(src, true)])
    expect(asked).toEqual([me])
    expect(told).toEqual([true, true])
    replies[me] = out()
    await Promise.all([account(src, true), account(src, true)])
    expect(asked).toEqual([me, me])
    expect(told).toEqual([true, true, false, false])
  })

  it('an answer that comes after signing in is not believed', async () => {
    let late!: (r: Response) => void
    const { account, signIn, watchAccount } = await load()
    const told: Account[] = []
    watchAccount((a) => told.push(a))
    void account({ ...src, fetch: () => new Promise<Response>((r) => (late = r)) })
    replies['/v1/parent/login'] = inn({ open: true })
    await signIn(src, 'a@example.com', '123456')
    late(new Response(JSON.stringify(out()[1]), { status: 401 }))
    await new Promise((r) => setTimeout(r, 10))
    expect(told).toEqual([{ signedIn: true, email: 'a@example.com', children: [], questionnaire: true }])
    expect((await account(src)).signedIn).toBe(true)
  })
})

describe('signing out', () => {
  it.each<[string, Reply, string | null]>([
    ['done', [204, null], null],
    ['refused', [403, { error: { code: 'forbidden_origin' } }], '没有退出成功，过一会儿再点一次。'],
    ['asked too often', [429, { error: { code: 'rate_limited' } }], '没有退出成功，过一会儿再点一次。'],
    ['the school in trouble', [502, null], '没有收到学校的答复，可能还没退出，请再点一次。'],
    ['no answer', 'lost', '没有收到学校的答复，可能还没退出，请再点一次。'],
  ])('%s: the answers put aside go, and the parent is told how it stands', async (_, reply, says) => {
    replies['/v1/parent/logout'] = reply
    sessionStorage.setItem('sfb-questionnaire', '{}')
    const { signOut, signOutProblem } = await load()
    const leaving = signOut(src)
    expect(sessionStorage.length).toBe(0)
    expect(signOutProblem(await leaving)).toBe(says)
  })
})
