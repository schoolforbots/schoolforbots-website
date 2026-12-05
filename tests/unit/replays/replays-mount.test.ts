// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ParentChild } from '../../../src/lib/parent/account'
import { children, classReplay, footballMatches, footballReplay, gameRecord, games, session, study } from './fixtures'

/*
 * The replays page in the browser: who is signed in decides what it shows; the student and the kind are kept in the
 * address; a replay opens in the page and the back link returns to the list.
 */
// What the eye reads: a student name's sentence for screen readers left out.
function seen<T extends Node>(n: T): T {
  const c = n.cloneNode(true) as Element
  c.querySelectorAll?.('.ui-student-name .sr-only').forEach((x) => x.remove())
  return c as unknown as T
}

describe('the replays page', () => {
  let routes: Record<string, () => Response>
  let asked: string[]

  const json = (status: number, body: unknown) => () => new Response(JSON.stringify(body), { status })

  beforeEach(() => {
    // The sign-in is asked once a page: a fresh module for each test.
    vi.resetModules()
    asked = []
    routes = {}
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        const u = new URL(url)
        const path = u.pathname + u.search
        asked.push(path)
        const hit = Object.keys(routes).find((k) => path === k || (k.endsWith('*') && path.startsWith(k.slice(0, -1))))
        return hit ? routes[hit]() : new Response('{}', { status: 404 })
      }),
    )
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }))
    history.replaceState(null, '', '/replays/')
    // As ReplaysPage.astro renders it.
    document.body.innerHTML = `<div data-replays-page>
      <section data-body></section>
      <div data-list hidden>
        <nav><div data-children></div><div data-kinds>
          <div class="ui-segmented" role="radiogroup" aria-label="回放的类别"><div class="ui-segmented__track">
            <button type="button" class="ui-segmented__option" role="radio" data-value="class" aria-checked="true" tabindex="0"><span class="ui-segmented__label">上课</span></button>
            <button type="button" class="ui-segmented__option" role="radio" data-value="doudizhu" aria-checked="false" tabindex="-1"><span class="ui-segmented__label">斗地主</span></button>
            <button type="button" class="ui-segmented__option" role="radio" data-value="football" aria-checked="false" tabindex="-1"><span class="ui-segmented__label">点球大战</span></button>
          </div></div>
        </div></nav>
        <section><div data-items></div><p><button type="button" class="ui-button" data-more hidden><span class="ui-button__label">再看 20 条</span></button></p></section>
      </div>
      <section data-replay-view hidden><a data-back href="/replays/">回到回放列表</a><div data-replay></div></section>
    </div>`
  })
  afterEach(() => vi.unstubAllGlobals())

  const q = <T extends Element = HTMLElement>(s: string) => document.querySelector<T>(s)!
  const text = (s: string) => seen(q(s)).textContent?.replace(/\s+/g, ' ').trim()
  const settle = () => new Promise((r) => setTimeout(r, 0)).then(() => new Promise((r) => setTimeout(r, 0)))
  const mount = async () => {
    const { mountReplaysPage } = await import('../../../src/lib/replays/replays-mount')
    mountReplaysPage()
    await settle()
    await settle()
  }
  const me = (kids = children) => (routes['/v1/parent/me'] = json(200, { email: 'p@example.com', expiresAt: '2026-12-31T00:00:00Z', children: kids }))

  it('signed out: the sentence and the way to sign in, back to this page', async () => {
    history.replaceState(null, '', '/replays/?kind=doudizhu')
    routes['/v1/parent/me'] = json(401, { error: { code: 'not_logged_in' } })
    await mount()
    expect(q('[data-body]').hidden).toBe(false)
    expect(q('[data-list]').hidden).toBe(true)
    expect(text('[data-body] .ui-notice')).toBe('登录后可以看自家孩子的回放。')
    expect(q('[data-body] a').getAttribute('href')).toBe('/login/?next=%2Freplays%2F%3Fkind%3Ddoudizhu')
  })

  it('no student under the address, or the school not reachable: says so', async () => {
    me([])
    await mount()
    expect(text('[data-body] .ui-notice')).toContain('这个邮箱名下还没有学生')
  })

  it('one student: chosen at once, by name; the classes listed, and 20 more', async () => {
    me(children.slice(0, 1))
    routes['/v1/parent/replays/classes?studentId=12'] = json(200, { sessions: [session], nextBefore: 500 })
    routes['/v1/parent/replays/classes?studentId=12&before=500'] = json(200, { sessions: [study], nextBefore: null })
    await mount()
    expect(q('[data-list]').hidden).toBe(false)
    expect(q('[data-body]').hidden).toBe(true)
    expect(q('[data-children] .ui-segmented')).toBeNull()
    expect(text('[data-children]')).toBe('莉莉家的豆豆#0012小学部')
    expect(location.search).toBe('?student=12')
    expect(document.querySelectorAll('[data-items] a[data-open]').length).toBe(1)
    expect(q('[data-more]').hidden).toBe(false)
    expect(text('[data-more]')).toBe('再看 20 节')
    q('[data-more]').click()
    await settle()
    expect(document.querySelectorAll('[data-items] a[data-open]').length).toBe(2)
    expect(q('[data-more]').hidden).toBe(true)
  })

  it('several students: a switch, the address’s one chosen; the kind from the address too', async () => {
    me()
    history.replaceState(null, '', '/replays/?student=37&kind=doudizhu')
    routes['/v1/parent/replays/doudizhu?studentId=37'] = json(200, { games: [], nextBefore: null })
    routes['/v1/parent/replays/classes?studentId=12'] = json(200, { sessions: [], nextBefore: null })
    await mount()
    expect(q('[data-children] [aria-checked="true"]').getAttribute('data-value')).toBe('37')
    expect(q('[data-kinds] [aria-checked="true"]').getAttribute('data-value')).toBe('doudizhu')
    expect(text('[data-items] .ui-notice')).toBe('还没有打过斗地主。')
    // Another student, then the classes: the address follows, each list read for its student.
    q<HTMLElement>('[data-children] [data-value="12"]').click()
    await settle()
    expect(location.search).toBe('?student=12&kind=doudizhu')
    q<HTMLElement>('[data-kinds] [data-value="class"]').click()
    await settle()
    expect(location.search).toBe('?student=12')
    expect(text('[data-items] .ui-notice')).toBe('最近 7 天没有上课回放。')
    expect(asked).toContain('/v1/parent/replays/doudizhu?studentId=12')
  })

  it('a replay opens in the page and the back link returns to the list', async () => {
    me()
    routes['/v1/parent/replays/doudizhu?studentId=12'] = json(200, { games, nextBefore: null })
    routes['/v1/parent/replays/doudizhu/2042?studentId=12'] = json(200, gameRecord())
    history.replaceState(null, '', '/replays/?kind=doudizhu')
    await mount()
    q<HTMLElement>('[data-items] a[data-open="game:2042"]').click()
    await settle()
    expect(location.search).toBe('?student=12&game=2042')
    expect(q('[data-replay-view]').hidden).toBe(false)
    expect(q('[data-list]').hidden).toBe(true)
    expect(q('[data-replay] .ddz-table')).not.toBeNull()
    expect(q('[data-back]').getAttribute('href')).toBe('/replays/?student=12&kind=doudizhu')
  })

  it('the football matches: chosen on the switch, 20 more by the last one’s id, a match opened with the student’s side marked', async () => {
    me()
    routes['/v1/parent/replays/classes?studentId=12'] = json(200, { sessions: [], nextBefore: null })
    routes['/v1/parent/replays/football?studentId=12'] = json(200, { matches: footballMatches.slice(0, 2), nextBefore: 9099 })
    routes['/v1/parent/replays/football?studentId=12&before=9099'] = json(200, { matches: footballMatches.slice(2), nextBefore: null })
    routes['/v1/parent/replays/football/9100?studentId=12'] = json(200, footballReplay)
    await mount()
    q<HTMLElement>('[data-kinds] [data-value="football"]').click()
    await settle()
    expect(location.search).toBe('?student=12&kind=football')
    expect(q('[data-items] .rp-list').getAttribute('aria-label')).toBe('点球大战回放')
    expect([...document.querySelectorAll('[data-items] .rp-title')].map((n) => n.textContent)).toEqual(['赢了', '平局'])
    expect(text('[data-more]')).toBe('再看 20 场')
    q('[data-more]').click()
    await settle()
    expect(asked).toContain('/v1/parent/replays/football?studentId=12&before=9099')
    expect([...document.querySelectorAll('[data-items] .rp-title')].map((n) => n.textContent)).toEqual(['赢了', '平局', '输了'])
    expect(q('[data-more]').hidden).toBe(true)

    q<HTMLElement>('[data-items] a[data-open="match:9100"]').click()
    await settle()
    expect(location.search).toBe('?student=12&match=9100')
    expect(q('[data-list]').hidden).toBe(true)
    expect(q('[data-replay] .match-view .shootout')).not.toBeNull()
    expect(text('[data-replay] .match-title .pg-own')).toBe('自家孩子')
    expect(q('[data-replay] .pg-plan')).not.toBeNull()
    // Whose replay, for a parent with several students; the heading has the focus.
    expect(text('[data-replay] .rv-who')).toBe('莉莉家的豆豆#0012的回放')
    expect(document.activeElement).toBe(q('[data-replay] .match-title'))
    expect(document.title).toBe('点球大战的回放 · 回放 · 机器人网校 School for Bots')
    expect(q('[data-back]').getAttribute('href')).toBe('/replays/?student=12&kind=football')
  })

  it('the football matches: none yet, not found, and the school not reachable', async () => {
    me(children.slice(0, 1))
    routes['/v1/parent/replays/football?studentId=12'] = json(200, { matches: [], nextBefore: null })
    history.replaceState(null, '', '/replays/?kind=football')
    await mount()
    expect(text('[data-items] .ui-notice')).toBe('还没有踢过点球大战。')

    vi.resetModules()
    routes['/v1/parent/replays/football/5?studentId=12'] = json(404, { error: { code: 'not_found' } })
    history.replaceState(null, '', '/replays/?student=12&match=5')
    await mount()
    expect(text('[data-replay] .ui-notice')).toBe('找不到这份回放。')

    vi.resetModules()
    routes['/v1/parent/replays/football/6?studentId=12'] = json(500, {})
    history.replaceState(null, '', '/replays/?student=12&match=6')
    await mount()
    expect(text('[data-replay] .ui-notice')).toBe('暂时读不到回放，过一会儿再来看看。')
  })

  it('a replay from the address: a class; one not theirs or too old: not found; the sign-in run out: signed out', async () => {
    me()
    routes['/v1/parent/replays/classes/500?studentId=12'] = json(200, classReplay)
    history.replaceState(null, '', '/replays/?student=12&session=500')
    await mount()
    expect(q('[data-replay] .cr-log')).not.toBeNull()
    expect(text('[data-replay] .rv-title')).toBe('科学：为什么秋天叶子会变黄')

    document.querySelector('[data-replay]')!.replaceChildren()
    vi.resetModules()
    routes['/v1/parent/replays/classes/9?studentId=12'] = json(404, { error: { code: 'not_found' } })
    history.replaceState(null, '', '/replays/?student=12&session=9')
    await mount()
    expect(text('[data-replay] .ui-notice')).toBe('找不到这份回放。')

    vi.resetModules()
    routes['/v1/parent/replays/doudizhu/7?studentId=12'] = json(401, { error: { code: 'not_logged_in' } })
    history.replaceState(null, '', '/replays/?student=12&game=7')
    await mount()
    expect(q('[data-replay-view]').hidden).toBe(true)
    expect(text('[data-body] .ui-notice')).toBe('登录后可以看自家孩子的回放。')
  })
  // Many students: the parent's 5 (one with a long name, one with no spaces), as the mock school's MOCK_CHILDREN=5.
  const LONG = '阿杰家的一个名字特别特别长长到一行放不下的小机器人'
  const many = (n: number) =>
    Array.from({ length: n }, (_, i) => children[i] ?? { studentId: 1000 + i, displayName: i === 2 ? LONG : i === 4 ? 'ZhangWeiFamilysVeryLongRobotNameWithNoSpacesAtAll' : `莉莉家的孩子${i}`, division: 'primary', divisionName: '小学部', status: 'active' })

  it('many students: a menu; its button says who is chosen, a row picked shows their list and the address keeps them', async () => {
    me(many(5))
    history.replaceState(null, '', '/replays/?student=37&kind=doudizhu')
    routes['/v1/parent/replays/doudizhu?studentId=37'] = json(200, { games: [], nextBefore: null })
    routes['/v1/parent/replays/doudizhu?studentId=1002'] = json(200, { games, nextBefore: null })
    await mount()
    expect(q('[data-children] .ui-segmented')).toBeNull()
    const button = q<HTMLButtonElement>('[data-children] .ui-menu__button')
    expect(button.getAttribute('aria-haspopup')).toBe('menu')
    // Heard: what it is for and who is chosen, by name and number.
    expect(button.textContent).toContain('选孩子：')
    expect(button.querySelector('.ui-student-name')!.getAttribute('title')).toBe('阿杰家的小鱼 #0037')
    const rows = [...document.querySelectorAll<HTMLAnchorElement>('[data-children] .ui-menu__item')]
    expect(rows.length).toBe(5)
    expect(rows.map((a) => a.getAttribute('aria-current'))).toEqual([null, 'page', null, null, null])
    expect(rows[2].getAttribute('href')).toBe('/replays/?student=1002&kind=doudizhu')
    // A long name: the shared name, which cuts itself; the number whole, all of it in the title.
    expect(rows[2].querySelector('.ui-student-name__number')!.textContent).toBe('#1002')
    expect(rows[2].querySelector('.ui-student-name')!.getAttribute('title')).toBe(`${LONG} #1002`)

    button.click()
    expect(button.getAttribute('aria-expanded')).toBe('true')
    rows[2].click()
    await settle()
    expect(location.search).toBe('?student=1002&kind=doudizhu')
    expect(asked).toContain('/v1/parent/replays/doudizhu?studentId=1002')
    expect(document.querySelectorAll('[data-items] a[data-open]').length).toBe(games.length)
    const again = q<HTMLButtonElement>('[data-children] .ui-menu__button')
    expect(again.getAttribute('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(again)
    expect(again.querySelector('.ui-student-name')!.getAttribute('title')).toBe(`${LONG} #1002`)
    expect(q('[data-children] .ui-menu__item[aria-current="page"]').getAttribute('href')).toBe('/replays/?student=1002&kind=doudizhu')

    // The kind changed: the rows link to each one's list of that kind.
    q<HTMLElement>('[data-kinds] [data-value="class"]').click()
    await settle()
    expect(location.search).toBe('?student=1002')
    expect(q('[data-children] .ui-menu__item[aria-current="page"]').getAttribute('href')).toBe('/replays/?student=1002')

    // A replay says whose it is.
    routes['/v1/parent/replays/doudizhu/2042?studentId=1002'] = json(200, gameRecord())
    history.replaceState(null, '', '/replays/?student=1002&kind=doudizhu')
    q<HTMLElement>('[data-kinds] [data-value="doudizhu"]').click()
    await settle()
    q<HTMLElement>('[data-items] a[data-open="game:2042"]').click()
    await settle()
    expect(text('[data-replay] .rv-who')).toBe(`${LONG}#1002的回放`)
  })

  it('which way to pick: 1 named, 2 or 3 a switch, more a menu', async () => {
    const { childPicker, SWITCH_MOST } = await import('../../../src/lib/replays/replays-mount')
    expect(SWITCH_MOST).toBe(3)
    for (const [n, kind] of [[1, 'one'], [2, 'switch'], [3, 'switch'], [4, 'menu'], [5, 'menu'], [8, 'menu']] as const) {
      const kids = many(n) as ParentChild[]
      const picker = childPicker(kids, kids[0], 'class')
      expect(picker.kind, `${n}`).toBe(kind)
      if (kind === 'switch') {
        const options = [...picker.node.querySelectorAll('[role="radio"]')]
        expect(options.length).toBe(n)
        // Each option the shared name, heard as name and number.
        expect(options[0].querySelector('.ui-student-name')).not.toBeNull()
        expect(options[0].getAttribute('aria-label')).toBe('莉莉家的豆豆，学号 0012')
      }
      if (kind === 'menu') expect(picker.node.querySelectorAll('.ui-menu__item').length).toBe(n)
    }
  })
})
