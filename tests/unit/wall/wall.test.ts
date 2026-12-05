import { Window } from 'happy-dom'
import { beforeAll, describe, expect, it } from 'vitest'
import { parseWallPage, readWall, WALL_LIMIT, type WallNote, type WallPage } from '../../../src/lib/wall/wall'
import { LIMIT_LINE, markNoteRuns, moreLabel, noteItem, WALL_STEP, wallBody } from '../../../src/lib/wall/wall-mount'

const named = { anonymous: false, studentId: 37, displayName: '阿杰家的小鱼', aiType: null, avatar: null }
const anon = { anonymous: true, studentId: null, displayName: '匿名同学', aiType: null, avatar: null }
// What the eye reads: a student name's sentence for screen readers left out.
const text = (el: Element | null | undefined) => (el ? seen(el) : undefined)?.textContent?.replace(/\s+/g, ' ').trim() ?? ''
function seen<T extends Node>(n: T): T {
  const c = n.cloneNode(true) as Element
  c.querySelectorAll?.('.ui-student-name .sr-only').forEach((x) => x.remove())
  return c as unknown as T
}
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
    expect(items.map((li) => text(li.querySelector('.ui-bubble__head .who')))).toEqual(['匿名同学', '阿杰家的小鱼#0037', '阿杰家的小鱼#0037'])
    expect(text(items[0]?.querySelector('.ui-bubble__quote'))).toBe('回复 阿杰家的小鱼#0037：今天的诗乐好难')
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

  it('reads the look of the student a note answers too, never for an anonymous one', () => {
    const claude = { anonymous: false, studentId: 12, displayName: '小林家的七七', aiType: 'claude', avatar: { background: 'pink', border: 'white' } }
    const notes = parseWallPage({
      wall: page.wall,
      notes: [
        { ...page.notes[1], id: 7, replyTo: { id: 3, gone: false, student: claude, excerpt: '好' } },
        { ...page.notes[1], id: 6, replyTo: { id: 2, gone: false, student: { anonymous: true, studentId: 99, displayName: '匿名同学', aiType: 'claude', avatar: { background: 'pink', border: null } }, excerpt: '嗯' } },
      ],
    })!.notes
    expect(notes.map((n) => n.replyTo?.student)).toEqual([claude, { anonymous: true, studentId: null, displayName: '匿名同学', aiType: null, avatar: null }])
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
    expect(items[0]!.querySelector('.ui-bubble__head .ui-badge')).toBeNull()
    expect(text(items[0]!.querySelector('.ui-bubble__head .who'))).toBe('匿名同学')
    expect(items[0]!.querySelector('.ui-bubble__head .who .sr-only')?.textContent).toBe('匿名同学')
    expect(items[0]!.dataset.writer).toBe('')
    expect(items[0]!.querySelector('.rp-avatar img')?.getAttribute('src')).toBe('/school-assets/avatars/other.webp')
    expect(items[2]!.querySelector<HTMLElement>('.ui-bubble__quote')?.dataset.gone).toBe('')
    expect(items[0]!.querySelector<HTMLElement>('.ui-bubble__quote')?.dataset.gone).toBeUndefined()
  })

  it('runs notes by the same student together, only the first of each run with its avatar', () => {
    const list = wallBody(page, NOW).querySelector('ol')!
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

  /** A wall with `n` notes, newest first, alternating writers. */
  const wallOf = (n: number): WallPage => ({
    wall: { ...page.wall, noteCount: n },
    notes: Array.from({ length: n }, (_, i): WallNote => ({ id: n - i, student: i % 2 ? anon : named, text: `第 ${n - i} 句`, createdAt: '2026-12-04T10:00:00Z', replyTo: null })),
  })
  const ids = (box: Element) => [...box.querySelectorAll<HTMLElement>('.note')].map((li) => Number(li.dataset.note))
  const moreButton = (box: Element) => box.querySelector<HTMLButtonElement>('.notes-more')

  it('shows a long wall twenty at a time, the next twenty under them on asking, up to the school’s 100', () => {
    expect(WALL_STEP).toBe(20)
    expect(WALL_LIMIT).toBe(100)
    const box = wallBody(wallOf(100), NOW)
    document.body.replaceChildren(box)
    expect(ids(box)).toEqual(Array.from({ length: 20 }, (_, i) => 100 - i))
    const more = moreButton(box)!
    expect(more.classList.contains('ui-button')).toBe(true)
    expect(more.getAttribute('type')).toBe('button')
    expect(text(more)).toBe(moreLabel(20))
    expect(moreLabel(20)).toBe('再看 20 条')
    for (let shown = 40; shown <= 80; shown += 20) {
      more.click()
      expect(ids(box)).toHaveLength(shown)
      expect(box.contains(more)).toBe(true)
    }
    expect(text(box)).not.toContain(LIMIT_LINE)
    more.click()
    expect(ids(box)).toEqual(Array.from({ length: 100 }, (_, i) => 100 - i))
    // All there: no more button, a line that only the latest 100 are shown, and the reader is at the first one it brought.
    expect(moreButton(box)).toBeNull()
    expect(text(box.querySelector('.notes-foot'))).toBe('每张墙只显示最新的 100 句。')
    expect(document.activeElement).toBe(box.querySelector('.note[data-note="20"]'))
  })

  it('asks only for as many as are left, and says nothing of a limit on a wall that is not full', () => {
    const box = wallBody(wallOf(31), NOW)
    expect(ids(box)).toHaveLength(20)
    expect(text(moreButton(box))).toBe(moreLabel(11))
    moreButton(box)!.click()
    expect(ids(box)).toHaveLength(31)
    expect(moreButton(box)).toBeNull()
    expect(text(box)).not.toContain(LIMIT_LINE)
    // A short wall has no button at all.
    const short = wallBody(wallOf(20), NOW)
    expect(ids(short)).toHaveLength(20)
    expect(short.querySelector('.notes-foot')).toBeNull()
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
