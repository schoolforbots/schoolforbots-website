// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Account, Sources } from '../../../src/lib/parent/account'

type Reply = [number, unknown] | 'lost'
const asked: string[] = []
let replies: Record<string, Reply> = {}
const src: Sources = {
  api: 'http://127.0.0.1:9',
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
  // Each fresh module is one isolated page. Older modules share this test
  // window; don't let their channels start unrelated account requests.
  vi.stubGlobal('BroadcastChannel', undefined)
  vi.stubGlobal('fetch', () => { throw new Error('Account tests use only the injected school') })
  asked.length = 0
  replies = {}
  sessionStorage.clear()
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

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

describe('whether there are pictures to hand in or take back', () => {
  const said = (portraits?: unknown): Reply => [200, { email: 'a@example.com', children: [], ...(portraits === undefined ? {} : { portraits }) }]
  it.each<[string, Reply, boolean]>([
    ['open', said({ open: true, kept: false }), true],
    ['closed, one kept', said({ open: false, kept: true }), true],
    ['closed, none kept', said({ open: false, kept: false }), false],
    ['a school before them', said(), false],
    ['said some other way', said('open'), false],
    ['signed out, open', [401, { error: { code: 'not_logged_in', portraits: { open: true } } }], false],
  ])('%s', async (_, reply, sees) => {
    replies[me] = reply
    const { account, seesPortraits } = await load()
    expect(seesPortraits(await account(src))).toBe(sees)
  })

  it('asks again after signing in, when the sign-in says nothing of them', async () => {
    replies['/v1/parent/login'] = said()
    replies[me] = said({ open: true, kept: false })
    const { signIn, watchAccount, seesPortraits } = await load()
    const told: boolean[] = []
    watchAccount((a) => told.push(seesPortraits(a)))
    await signIn(src, 'a@example.com', '123456')
    await vi.waitFor(() => expect(told).toEqual([false, true]))
    expect(asked).toEqual(['/v1/parent/login', me])
  })

  it('protects the page if that account check fails', async () => {
    replies['/v1/parent/login'] = said()
    replies[me] = 'lost'
    const { signIn, watchAccount } = await load()
    const told: boolean[] = []
    watchAccount((a) => told.push(a.signedIn))
    await signIn(src, 'a@example.com', '123456')
    await new Promise((r) => setTimeout(r, 20))
    expect(told).toEqual([true, false])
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

  it('resumes every view from the winning check, without rechecking or disturbing a confirmed family', async () => {
    const { account, parentView } = await load()
    replies[me] = inn()
    const cleared = vi.fn()
    const seen: Account[] = []
    const resume = vi.fn(() => { void account(src).then((a) => seen.push(a)) })
    parentView(cleared, resume)
    await account(src)
    await account(src, true)
    expect(cleared).not.toHaveBeenCalled()
    replies[me] = 'lost'
    await account(src, true)
    await Promise.resolve()
    expect(seen.at(-1)).toEqual({ signedIn: false, unreachable: true })
    replies[me] = inn()
    await account(src, true)
    replies[me] = [200, { email: 'b@example.com' }]
    await account(src, true)
    await Promise.resolve()
    expect(cleared).toHaveBeenCalledTimes(3)
    expect(seen.at(-1)).toMatchObject({ signedIn: true, email: 'b@example.com' })
    expect(asked).toHaveLength(5)
    resume.mockImplementation(() => {}) // The next test shares this window but loads a new module.
  })

  it('an answer that comes after signing in is not believed', async () => {
    let late!: (r: Response) => void
    const { account, signIn, watchAccount } = await load()
    const told: Account[] = []
    watchAccount((a) => told.push(a))
    const waiting = account({ ...src, fetch: () => new Promise<Response>((r) => (late = r)) })
    replies['/v1/parent/login'] = [200, { email: 'a@example.com', questionnaire: { open: true }, portraits: { open: false, kept: false } }]
    await signIn(src, 'a@example.com', '123456')
    late(new Response(JSON.stringify(out()[1]), { status: 401 }))
    expect((await waiting).signedIn).toBe(true)
    await new Promise((r) => setTimeout(r, 10))
    expect(told).toEqual([{ signedIn: true, email: 'a@example.com', children: [], questionnaire: true, portraits: { open: false, kept: false } }])
    expect((await account(src)).signedIn).toBe(true)
  })
})

describe('a page left, and come back to', () => {
  const leave = () => window.dispatchEvent(new Event('pagehide'))
  const comeBack = () => window.dispatchEvent(new Event('pageshow'))
  const later = () => new Promise((r) => setTimeout(r, 10))
  const other: Account = { signedIn: true, email: 'b@example.com', children: [] }

  it.each(['while it is away', 'once it is back'])('does not believe what it asked before, answered %s', async (when) => {
    let answer!: (r: Response) => void
    const { account, watchAccount } = await load()
    const told: Account[] = []
    watchAccount((a) => told.push(a))
    const first = account({ ...src, fetch: () => new Promise<Response>((r) => (answer = r)) })
    const late = () => answer(new Response(JSON.stringify((inn() as [number, unknown])[1]), { status: 200 }))
    leave()
    if (when === 'while it is away') late()
    await later()
    expect(told).toEqual([])
    replies[me] = [200, { email: 'b@example.com', children: [] }]
    comeBack()
    const again = account(src, true)
    if (when === 'once it is back') late()
    expect(await again).toEqual(other)
    // Whoever asked before is told who it is now; the school is asked once.
    expect(await first).toEqual(other)
    await later()
    expect(told).toEqual([other])
    expect(asked).toEqual([me])
  })

  it('does not take a sign-in answered after it was left', async () => {
    let answer!: (r: Response) => void
    const { signIn, watchAccount } = await load()
    const told: Account[] = []
    watchAccount((a) => told.push(a))
    const signing = signIn({ ...src, fetch: () => new Promise<Response>((r) => (answer = r)) }, 'a@example.com', '123456')
    leave()
    comeBack()
    answer(new Response(JSON.stringify((inn() as [number, unknown])[1]), { status: 200 }))
    await signing
    await later()
    expect(told).toEqual([])
  })
})

describe('signing out', () => {
  it.each<[string, Reply, boolean]>([
    ['done', [204, null], true],
    ['refused', [429, { error: { code: 'rate_limited' } }], false],
    ['no answer', 'lost', false],
  ])('%s: what was put aside while it had no answer goes only when it is done', async (_, reply, gone) => {
    replies['/v1/parent/logout'] = reply
    const { signIn, signOut, signedOutHere } = await load()
    const leaving = signOut(src)
    sessionStorage.setItem('sfb-questionnaire', '{}')
    expect(signedOutHere()).toBe(false)
    await leaving
    expect(sessionStorage.length).toBe(gone ? 0 : 1)
    expect(signedOutHere()).toBe(gone)
    // It holds for this once: signed in again, a sign-in that runs out is one.
    replies['/v1/parent/login'] = inn()
    await signIn(src, 'a@example.com', '123456')
    await new Promise((r) => setTimeout(r, 0))
    expect(signedOutHere()).toBe(false)
  })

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
