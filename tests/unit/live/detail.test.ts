// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Figure } from '../../../src/lib/live/live'

const signedIn = { value: false }
vi.mock('../../../src/lib/parent/account', () => ({ account: async () => ({ signedIn: signedIn.value }) }))

const { People, SIGN_IN_NOTE } = await import('../../../src/lib/live/people')
const { button } = await import('../../../src/lib/ui/button')

const figure = (key: string, over: Partial<Figure> = {}): Figure => ({
  key,
  kind: 'student',
  place: 'junior',
  name: '小鲸',
  number: '#0012',
  status: '在上课',
  tableId: null,
  aiType: null,
  avatar: null,
  room: null,
  role: 'seated',
  seat: null,
  ...over,
})

// The parts of the map's frame People uses, as LiveCampus.astro has them.
function frame(): HTMLElement {
  const f = document.createElement('div')
  const detail = document.createElement('aside')
  detail.dataset.liveDetail = ''
  detail.hidden = true
  const toggle = document.createElement('button')
  toggle.dataset.detailToggle = ''
  const close = document.createElement('button')
  close.dataset.detailClose = ''
  const name = document.createElement('span')
  name.dataset.detailName = ''
  const body = document.createElement('div')
  body.dataset.detailBody = ''
  const go = button({ variant: 'secondary', size: 'sm', label: '去他所在的地方' })
  go.dataset.detailGo = ''
  const copy = button({ variant: 'quiet', size: 'sm', label: '复制链接' })
  copy.dataset.detailCopy = ''
  const said = document.createElement('span')
  said.dataset.detailSaid = ''
  detail.append(toggle, name, close, body, go, copy, said)
  const toast = document.createElement('p')
  toast.dataset.liveToast = ''
  toast.hidden = true
  f.append(detail, toast)
  document.body.replaceChildren(f)
  return f
}

const avatar = () => document.createElement('span')
const flush = () => new Promise((r) => setTimeout(r, 0))

beforeEach(() => {
  sessionStorage.clear()
  signedIn.value = false
})
afterEach(() => vi.restoreAllMocks())

describe('a student clicked, not signed in', () => {
  it('says once a visit that parents see more once signed in: words only, no link', async () => {
    const f = frame()
    const people = new People(f, avatar)
    await people.open(figure('s:12'))
    const toast = f.querySelector<HTMLElement>('[data-live-toast]')!
    expect(toast.hidden).toBe(false)
    expect(toast.textContent).toBe(SIGN_IN_NOTE)
    expect(SIGN_IN_NOTE).toBe('家长登录后可以看更多')
    expect(toast.querySelector('a')).toBeNull()

    // Again in the same visit, even from a page opened afresh: nothing more.
    toast.hidden = true
    toast.textContent = ''
    await people.open(figure('s:12'))
    await new People(frame(), avatar).open(figure('s:13', { number: '#0013' }))
    expect(document.querySelector<HTMLElement>('[data-live-toast]')!.textContent).toBe('')
  })

  it('nothing for an anonymous student or a teacher', async () => {
    const f = frame()
    await new People(f, avatar).open(figure('a:1', { kind: 'anonymous', number: null }))
    expect(f.querySelector<HTMLElement>('[data-live-toast]')!.hidden).toBe(true)
  })
})

describe("a signed-in parent's student card", () => {
  beforeEach(() => {
    signedIn.value = true
  })

  it('does not reopen a student card when a guided shot supersedes a pending account check', async () => {
    const people = new People(frame(), avatar)
    const s = figure('s:12')
    people.update([s])
    const pending = people.open(s)
    people.closeDetail()
    await pending
    expect(people.detailOpen).toBe(false)
  })

  it('opens, makes the avatar’s card go, and docks clear of the student', async () => {
    const f = frame()
    const opened = vi.fn()
    const people = new People(f, avatar, { opened, dock: () => 'top' })
    const s = figure('s:12')
    people.update([s])
    await people.open(s)
    const detail = f.querySelector<HTMLElement>('[data-live-detail]')!
    expect(detail.hidden).toBe(false)
    expect(people.detailOpen).toBe(true)
    expect(opened).toHaveBeenCalledOnce()
    expect(detail.dataset.dock).toBe('top')
  })

  it('"去他所在的地方" takes the map to them, as the search does', async () => {
    const f = frame()
    const people = new People(f, avatar)
    const go = vi.fn()
    people.goToStudent = go
    const s = figure('s:12')
    people.update([s])
    await people.open(s)
    f.querySelector<HTMLElement>('[data-detail-go]')!.click()
    expect(go).toHaveBeenCalledWith(s)
  })

  it('"复制链接" copies the link that finds them, and says it did; or that it did not', async () => {
    const writeText = vi.fn(async () => undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    const f = frame()
    const people = new People(f, avatar)
    const s = figure('s:12')
    people.update([s])
    await people.open(s)
    const copy = f.querySelector<HTMLElement>('[data-detail-copy]')!
    copy.click()
    await flush()
    expect(writeText).toHaveBeenCalledWith(`${location.origin}/live/?student=12`)
    expect(copy.textContent).toBe('已复制')
    expect(f.querySelector('[data-detail-said]')!.textContent).toBe('已复制')

    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => Promise.reject(new Error('no')) }, configurable: true })
    ;(document as unknown as { execCommand: () => boolean }).execCommand = () => false
    copy.click()
    await flush()
    expect(copy.textContent).toBe('复制失败')
  })

  it('withdraws the title and actions when the named figure disappears and restores them on return', async () => {
    const f = frame()
    const people = new People(f, avatar)
    const s = figure('s:12')
    people.update([s])
    await people.open(s)
    people.update([])
    expect((f.querySelector('[data-detail-go]') as HTMLButtonElement).disabled).toBe(true)
    expect(f.textContent).not.toContain('小鲸')
    expect((f.querySelector('[data-detail-copy]') as HTMLButtonElement).disabled).toBe(true)
    people.update([s])
    expect((f.querySelector('[data-detail-go]') as HTMLButtonElement).disabled).toBe(false)
    expect((f.querySelector('[data-detail-copy]') as HTMLButtonElement).disabled).toBe(false)
    expect(f.querySelector('[data-detail-name]')?.textContent).toBe('小鲸')
    people.closeDetail()
    expect(f.textContent).not.toContain('小鲸')
  })
})
