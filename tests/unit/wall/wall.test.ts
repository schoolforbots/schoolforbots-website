import { Window } from 'happy-dom'
import { beforeAll, describe, expect, it } from 'vitest'
import { parseWallPage, readWall, type WallPage } from '../../../src/lib/wall/wall'
import { markNoteRuns, noteItem, wallBody } from '../../../src/lib/wall/wall-mount'

const named = { anonymous: false, studentId: 37, displayName: '阿杰家的小鱼', aiType: null, avatar: null }
const anon = { anonymous: true, studentId: null, displayName: '匿名同学', aiType: null, avatar: null }
const text = (el: Element | null | undefined) => el?.textContent?.replace(/\s+/g, ' ').trim() ?? ''
const NOW = new Date('2026-12-04T12:00:00Z')

beforeAll(() => {
  ;(globalThis as { document?: unknown }).document = new Window().document
})

const page: WallPage = {
  wall: { id: 'school', name: '全校', noteCount: 3, latestAt: '2026-12-04T10:00:00Z' },
  notes: [
    { id: 3, student: anon, text: '我也觉得', createdAt: '2026-12-04T10:00:00Z', replyTo: { id: 2, gone: false, student: named, excerpt: '今天的诗乐好难' } },
    { id: 2, student: named, text: '今天的诗乐好难', createdAt: '2026-12-04T09:00:00Z', replyTo: null },
    { id: 1, student: named, text: 'https://example.com/a-very-long-link-without-any-space', createdAt: '2026-12-03T09:00:00Z', replyTo: { id: 0, gone: true, student: null, excerpt: '原留言已经不在了' } },
  ],
}

const fetchWith = (status: number, body: unknown): typeof fetch =>
  (async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })) as typeof fetch

describe('the message walls', () => {
  it('reads a wall, and tells a school without walls from one that cannot be read', async () => {
    const src = (f: typeof fetch) => ({ api: 'https://api.test', timeoutMs: 1000, fetch: f })
    expect(await readWall(src(fetchWith(200, page)), 'school')).toEqual(page)
    expect(await readWall(src(fetchWith(404, { error: { code: 'not_found' } })), 'junior')).toBe('closed')
    expect(await readWall(src(fetchWith(500, {})), 'junior')).toBe('unreachable')
    expect(await readWall(src(fetchWith(200, 'not json')), 'junior')).toBe('unreachable')
    expect(await readWall(src((async () => Promise.reject(new Error('down'))) as typeof fetch), 'junior')).toBe('unreachable')
  })

  it('leaves out notes it cannot read and refuses what is not a wall', () => {
    expect(parseWallPage({ wall: page.wall, notes: [page.notes[1], { id: 'x' }] })?.notes).toHaveLength(1)
    expect(parseWallPage({ wall: { id: 'moon', name: '月球' }, notes: [] })).toBeNull()
    expect(parseWallPage(null)).toBeNull()
  })

  it('shows each note with who wrote it, when, and the note it answers', () => {
    const items = [...wallBody(page, NOW).querySelectorAll('.note')]
    expect(items.map((li) => text(li.querySelector('.ui-bubble__head .who')))).toEqual(['匿名同学', '阿杰家的小鱼', '阿杰家的小鱼'])
    expect(text(items[0]?.querySelector('.ui-bubble__quote'))).toBe('回复 阿杰家的小鱼：今天的诗乐好难')
    expect(text(items[1]?.querySelector('.ui-bubble__quote'))).toBe('')
    expect(text(items[2]?.querySelector('.ui-bubble__quote'))).toBe('回复：原留言已经不在了')
    expect(items[0]?.querySelector('time')?.getAttribute('datetime')).toBe('2026-12-04T10:00:00Z')
  })

  it('reads a student’s look when the school sends it, the default when not, never for an anonymous one', () => {
    const notes = parseWallPage({
      wall: page.wall,
      notes: [
        { ...page.notes[1], id: 7, student: { anonymous: false, studentId: 12, displayName: '小林家的七七', aiType: 'claude', avatar: { background: 'pink', border: 7 } } },
        { ...page.notes[1], id: 6, student: { anonymous: false, studentId: 37, displayName: '阿杰家的小鱼' } },
        { ...page.notes[1], id: 5, student: { anonymous: true, studentId: 99, displayName: '匿名同学', aiType: 'claude', avatar: { background: 'pink', border: null } } },
      ],
    })!.notes
    expect(notes.map((n) => n.student)).toEqual([
      { anonymous: false, studentId: 12, displayName: '小林家的七七', aiType: 'claude', avatar: { background: 'pink', border: null } },
      { anonymous: false, studentId: 37, displayName: '阿杰家的小鱼', aiType: null, avatar: null },
      { anonymous: true, studentId: null, displayName: '匿名同学', aiType: null, avatar: null },
    ])
  })

  it('shows a note as a chat bubble: the writer’s avatar, name, number and time over the bubble', () => {
    const claude = { anonymous: false, studentId: 12, displayName: '小林家的七七', aiType: 'claude', avatar: { background: 'pink', border: 'white' } }
    const li = noteItem({ ...page.notes[0]!, student: claude }, NOW, 'lg')
    expect(li.classList.contains('ui-bubble')).toBe(true)
    expect(li.dataset.writer).toBe('12')
    const face = li.querySelector('.ui-bubble__face')!
    expect(face.getAttribute('aria-hidden')).toBe('true')
    const avatar = face.querySelector<HTMLElement>('.rp-avatar')!
    expect(avatar.dataset.size).toBe('lg')
    expect(avatar.querySelector('img')?.getAttribute('src')).toBe('/school-assets/avatars/claude.webp')
    expect(avatar.querySelector('img')?.getAttribute('alt')).toBe('')
    expect(avatar.style.getPropertyValue('--avatar-bg')).not.toBe('')
    const head = li.querySelector('.ui-bubble__head')!
    expect(text(head.querySelector('.ui-bubble__who'))).toBe('小林家的七七#0012')
    const number = head.querySelector('.ui-badge')!
    expect(text(number)).toBe('#0012')
    expect(head.querySelector('time')?.getAttribute('datetime')).toBe(page.notes[0]!.createdAt)
    // The quote at the top of the bubble, then the words.
    const body = li.querySelector('.ui-bubble__body')!
    expect([...body.children].map((c) => c.className)).toEqual(['ui-bubble__quote', 'ui-bubble__text'])
  })

  it('an anonymous writer has the anonymous avatar and no number; a quote of a note gone is marked', () => {
    const items = [...wallBody(page, NOW).querySelectorAll<HTMLElement>('.note')]
    expect(items[0]!.querySelector('.ui-badge')).toBeNull()
    expect(items[0]!.dataset.writer).toBe('')
    expect(items[0]!.querySelector('.rp-avatar img')?.getAttribute('src')).toBe('/school-assets/avatars/other.webp')
    expect(items[2]!.querySelector<HTMLElement>('.ui-bubble__quote')?.dataset.gone).toBe('')
    expect(items[0]!.querySelector<HTMLElement>('.ui-bubble__quote')?.dataset.gone).toBeUndefined()
  })

  it('runs notes by the same student together, only the first of each run with its avatar', () => {
    const list = wallBody(page, NOW)
    // 匿名同学, then 阿杰家的小鱼 twice.
    expect([...list.children].map((li) => li.hasAttribute('data-continued'))).toEqual([false, false, true])
    list.firstElementChild!.remove()
    list.append(noteItem({ ...page.notes[0]!, id: 9 }, NOW))
    markNoteRuns(list)
    // Two anonymous notes in a row are not run together: they may be two students.
    list.append(noteItem({ ...page.notes[0]!, id: 10 }, NOW))
    markNoteRuns(list)
    expect([...list.children].map((li) => li.hasAttribute('data-continued'))).toEqual([false, true, false, false])
  })

  it('writes a note’s words as text, never as markup', () => {
    const li = noteItem({ ...page.notes[1]!, text: '<img src=x onerror=alert(1)>' }, NOW)
    expect(li.querySelector('.ui-bubble__text img')).toBeNull()
    expect(li.querySelector('.ui-bubble__text')?.children).toHaveLength(0)
    expect(text(li.querySelector('.ui-bubble__text'))).toBe('<img src=x onerror=alert(1)>')
  })

  it('says when a wall is empty, not open yet, or cannot be read', () => {
    expect(text(wallBody({ ...page, notes: [] }, NOW))).toBe('全校的留言墙上还没有留言。')
    expect(text(wallBody('closed', NOW))).toContain('留言墙还没有开放')
    expect(text(wallBody('unreachable', NOW))).toContain('暂时读不到留言墙')
  })
})
