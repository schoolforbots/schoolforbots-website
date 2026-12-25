// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mountStatusStrip, readStatus, safeSessionStorage, underMaintenance, type MountDeps } from '../../../src/lib/status/mount'
import { skeletonHtml, wordNode } from '../../../src/lib/ui/skeleton'

const CAL = 'https://api.test/v1/school-calendar'
const SF = 'https://status.test/status.json'
// As StatusStrip.astro renders it: a placeholder as long as a sentence, its words for screen readers.
const LOADING = '正在读取学校状态'
const calendar = {
  today: '2026-11-12',
  state: 'in_term',
  breakName: null,
  reopensOn: null,
  openingDay: null,
  breaks: [],
  maintenance: null,
}

class FakeStorage {
  data = new Map<string, string>()
  get length() {
    return this.data.size
  }
  clear() {
    this.data.clear()
  }
  getItem(k: string) {
    return this.data.get(k) ?? null
  }
  key(i: number) {
    return [...this.data.keys()][i] ?? null
  }
  removeItem(k: string) {
    this.data.delete(k)
  }
  setItem(k: string, v: string) {
    this.data.set(k, v)
  }
}

function strip(): HTMLElement {
  document.body.innerHTML = `<section data-status-strip><p data-status-text>${skeletonHtml([wordNode(11)], { what: '学校状态', inline: true })}</p></section>`
  return document.querySelector('[data-status-strip]') as HTMLElement
}

function deps(fetchFn: unknown, storage: Storage | null, calendarCors = true): MountDeps {
  return {
    sources: {
      calendarCors,
      calendarUrl: CAL,
      statusFileUrl: SF,
      timeoutMs: 1000,
      fetch: fetchFn as typeof fetch,
    },
    storage,
    now: () => new Date('2026-11-12T10:00:00Z'),
    cacheMs: 300000,
    statusFileUrl: SF,
    cannotConnectHref: '/docs/help/cannot-connect/',
  }
}

const okFetch = () =>
  vi.fn(async (url: string) => {
    if (url === CAL) return new Response(JSON.stringify(calendar), { status: 200 })
    throw new TypeError('Failed to fetch')
  })

const text = (el: HTMLElement) => el.querySelector('[data-status-text]')?.textContent

beforeEach(() => {
  document.body.innerHTML = ''
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('mountStatusStrip', () => {
  it('shows the cached view without any request', async () => {
    const storage = new FakeStorage()
    const el = strip()
    await mountStatusStrip(el, deps(okFetch(), storage as unknown as Storage))
    const f = vi.fn()
    const el2 = strip()
    await mountStatusStrip(el2, deps(f, storage as unknown as Storage))
    expect(f).not.toHaveBeenCalled()
    expect(text(el2)).toBe('学校状态正常 · 学期中')
    expect(el2.dataset.tone).toBe('ok')
  })

  it('renders the resolved view and caches it', async () => {
    const storage = new FakeStorage()
    const el = strip()
    await mountStatusStrip(el, deps(okFetch(), storage as unknown as Storage))
    expect(text(el)).toBe('学校状态正常 · 学期中')
    expect(el.dataset.tone).toBe('ok')
    expect(storage.length).toBe(1)
  })

  it('still renders when storage is null', async () => {
    const el = strip()
    await mountStatusStrip(el, deps(okFetch(), null))
    expect(text(el)).toBe('学校状态正常 · 学期中')
  })

  it('unknown shows a link to the status file', async () => {
    const el = strip()
    const f = vi.fn(async () => {
      throw new TypeError('Failed to fetch')
    })
    await mountStatusStrip(el, deps(f, null, false))
    expect(el.dataset.tone).toBe('unknown')
    expect(el.querySelector(`a[href="${SF}"]`)?.textContent).toBe('看状态文件')
  })

  it('does not duplicate the link when mounted again', async () => {
    const el = strip()
    const f = vi.fn(async () => {
      throw new TypeError('Failed to fetch')
    })
    await mountStatusStrip(el, deps(f, null, false))
    await mountStatusStrip(el, deps(f, null, false))
    expect(el.querySelectorAll('a')).toHaveLength(1)
  })

  it('keeps the placeholder while the requests are pending', async () => {
    const el = strip()
    const f = vi.fn(() => new Promise<Response>(() => {}))
    void mountStatusStrip(el, deps(f, null))
    await Promise.resolve()
    expect(text(el)).toBe(LOADING)
    expect(el.querySelector('[data-status-text] .ui-skeleton')).not.toBeNull()
    expect(el.dataset.tone).toBeUndefined()
  })

  it('falls back to the unknown text when something throws', async () => {
    const el = strip()
    const f = vi.fn(() => {
      throw new Error('boom')
    })
    await mountStatusStrip(el, deps(f, null))
    expect(el.dataset.tone).toBe('unknown')
    expect(text(el)).toContain('状态暂时查不到')
  })

  it('renders and caches nothing when setItem throws', async () => {
    const storage = new FakeStorage()
    storage.setItem = () => {
      throw new DOMException('quota', 'QuotaExceededError')
    }
    const el = strip()
    await mountStatusStrip(el, deps(okFetch(), storage as unknown as Storage))
    expect(text(el)).toBe('学校状态正常 · 学期中')
    expect(el.dataset.tone).toBe('ok')
    expect(storage.length).toBe(0)
  })

  it('still renders when the clock throws', async () => {
    const el = strip()
    const d = deps(okFetch(), null)
    d.now = () => {
      throw new Error('clock')
    }
    await mountStatusStrip(el, d)
    expect(el.dataset.tone).toBe('unknown')
  })
})

describe('safeSessionStorage', () => {
  it('returns the storage when it works', () => {
    expect(safeSessionStorage()).toBe(window.sessionStorage)
  })

  it('returns null when reading window.sessionStorage throws', () => {
    vi.spyOn(window, 'sessionStorage', 'get').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError')
    })
    expect(safeSessionStorage()).toBeNull()
  })

  it('returns null when getItem throws', () => {
    vi.spyOn(window.sessionStorage, 'getItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError')
    })
    expect(safeSessionStorage()).toBeNull()
  })
})

describe('underMaintenance', () => {
  const cal = { today: '2026-12-01', state: 'in_term', breakName: null, reopensOn: null, openingDay: null } as const
  it('the calendar or the status file saying maintenance; nothing else', () => {
    const m = { message: '升级', since: '2026-12-01T15:00:00Z', expectedBackAt: null }
    expect(underMaintenance({ kind: 'calendar', calendar: { ...cal, maintenance: m } })).toBe(true)
    expect(underMaintenance({ kind: 'calendar', calendar: { ...cal, maintenance: null } })).toBe(false)
    expect(underMaintenance({ kind: 'sentinel', status: 'maintenance', message: null })).toBe(true)
    expect(underMaintenance({ kind: 'sentinel', status: 'down', message: null })).toBe(false)
    expect(underMaintenance({ kind: 'unreachable-here' })).toBe(false)
    expect(underMaintenance({ kind: 'unknown' })).toBe(false)
  })
})

describe('readStatus, the calendar alone', () => {
  const only = (fetchFn: unknown, storage: Storage | null): MountDeps => {
    const d = deps(fetchFn, storage)
    return { ...d, sources: { ...d.sources, calendarOnly: true } }
  }
  it('does not take what the status file said on another page', async () => {
    const storage = new FakeStorage()
    const down = vi.fn(async (url: string) => {
      if (url === SF) return new Response(JSON.stringify({ status: 'maintenance', message: '维护' }), { status: 200 })
      throw new TypeError('Failed to fetch')
    })
    expect((await readStatus(deps(down, storage))).kind).toBe('sentinel')
    down.mockClear()
    expect(await readStatus(only(down, storage))).toEqual({ kind: 'unknown' })
    expect(down.mock.calls.map(([url]) => url)).toEqual([CAL])
    // Nor does its not knowing keep the next page from the status file.
    expect((await readStatus(deps(down, storage))).kind).toBe('sentinel')
  })
  it('takes the calendar another page read', async () => {
    const storage = new FakeStorage()
    await readStatus(deps(okFetch(), storage))
    const none = vi.fn()
    expect((await readStatus(only(none, storage))).kind).toBe('calendar')
    expect(none).not.toHaveBeenCalled()
  })
})
