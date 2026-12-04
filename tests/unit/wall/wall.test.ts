import { Window } from 'happy-dom'
import { beforeAll, describe, expect, it } from 'vitest'
import { parseWallPage, readWall, type WallPage } from '../../../src/lib/wall/wall'
import { noteItem, wallBody } from '../../../src/lib/wall/wall-mount'

const named = { anonymous: false, studentId: 37, displayName: '阿杰家的小鱼' }
const anon = { anonymous: true, studentId: null, displayName: '匿名同学' }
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
    expect(items.map((li) => text(li.querySelector('.note-head .who')))).toEqual(['匿名同学', '阿杰家的小鱼', '阿杰家的小鱼'])
    expect(text(items[0]?.querySelector('.reply'))).toBe('回复 阿杰家的小鱼：今天的诗乐好难')
    expect(text(items[1]?.querySelector('.reply'))).toBe('')
    expect(text(items[2]?.querySelector('.reply'))).toBe('回复：原留言已经不在了')
    expect(items[0]?.querySelector('time')?.getAttribute('datetime')).toBe('2026-12-04T10:00:00Z')
  })

  it('writes a note’s words as text, never as markup', () => {
    const li = noteItem({ ...page.notes[1]!, text: '<img src=x onerror=alert(1)>' }, NOW)
    expect(li.querySelector('img')).toBeNull()
    expect(text(li.querySelector('.text'))).toBe('<img src=x onerror=alert(1)>')
  })

  it('says when a wall is empty, not open yet, or cannot be read', () => {
    expect(text(wallBody({ ...page, notes: [] }, NOW))).toBe('全校的留言墙上还没有留言。')
    expect(text(wallBody('closed', NOW))).toContain('留言墙还没有开放')
    expect(text(wallBody('unreachable', NOW))).toContain('暂时读不到留言墙')
  })
})
