// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { copyText, deliverPicture, FLASH_MS, flashLabel, schoolStamp, shotFileName, stampLine, studentLink, viewSlug } from '../../../src/lib/live/share'
import { shotScale, stampBox, stampFont } from '../../../src/lib/live/snapshot'
import { button } from '../../../src/lib/ui/button'

// 13:05 in UTC is 21:05 in Beijing; 16:30 UTC on the 9th is already the 10th there.
const evening = new Date('2026-12-09T13:05:00Z')
const pastMidnight = new Date('2026-12-09T16:30:00Z')

describe('the line in the corner of a picture', () => {
  it('the school, the place, the time in Beijing to the minute, the site', () => {
    expect(schoolStamp(evening)).toBe('2026-12-09 21:05')
    expect(schoolStamp(pastMidnight)).toBe('2026-12-10 00:30')
    expect(stampLine('初中部 · 晚班 · 2 班', evening)).toBe('机器人网校 · 初中部 · 晚班 · 2 班 · 北京时间 2026-12-09 21:05 · schoolforbots.org')
    expect(stampLine('全景', evening)).toBe('机器人网校 · 全景 · 北京时间 2026-12-09 21:05 · schoolforbots.org')
  })

  it('parts its pieces with the middle dot (U+00B7) between spaces, never a bullet', () => {
    const line = stampLine('全景', evening)
    expect(line).not.toContain('\u2022')
    expect(line.split(' \u00b7 ')).toEqual(['机器人网校', '全景', '北京时间 2026-12-09 21:05', 'schoolforbots.org'])
  })

  it('is drawn in Latin faces first, so the middle dot stays small, then the page faces', () => {
    expect(stampFont('"SFB Body", sans-serif')).toMatch(/^"Segoe UI", .*, "SFB Body", sans-serif$/)
    expect(stampFont('')).toMatch(/, sans-serif$/)
  })

  it('sits in the bottom right corner, its size following the picture, within bounds', () => {
    const small = stampBox(400, 250, 200)
    expect(small.size).toBe(11)
    expect(small.x + small.w).toBeLessThan(400)
    expect(small.y + small.h).toBeLessThan(250)
    expect(stampBox(4000, 2500, 600).size).toBe(18)
  })
})

describe('the picture file', () => {
  it('names the view in letters and digits, and the time in Beijing', () => {
    expect(shotFileName({ kind: 'campus' }, evening)).toBe('schoolforbots-live-campus-20261209-2105.png')
    expect(shotFileName({ kind: 'campus', clubs: true }, pastMidnight)).toBe('schoolforbots-live-campus-20261210-0030.png')
    expect(viewSlug({ kind: 'building', division: 'junior', room: null })).toBe('junior')
    expect(viewSlug({ kind: 'building', division: 'junior', room: 'evening-2' })).toBe('junior-evening-2')
    expect(viewSlug({ kind: 'hall', page: 1 })).toBe('club')
    expect(viewSlug({ kind: 'hall', page: 3 })).toBe('club-page-3')
    expect(viewSlug({ kind: 'table', tableId: 'tA9x' })).toBe('club-ta9x')
    expect(viewSlug({ kind: 'plaza' })).toBe('plaza')
    expect(viewSlug({ kind: 'art' })).toBe('art')
  })

  it('a table with no letters or digits in its id is still named', () => {
    expect(viewSlug({ kind: 'table', tableId: '桌' })).toBe('club')
    expect(viewSlug({ kind: 'table', tableId: 'x'.repeat(80) })).toHaveLength(40)
  })

  it('is drawn at the scene’s own resolution, between 1 and 3 times the page, never past 4096px wide', () => {
    expect(shotScale(1664, 736)).toBeCloseTo(1664 / 736)
    expect(shotScale(1664, 1664)).toBe(1)
    expect(shotScale(6000, 1000)).toBe(3)
    expect(shotScale(1664, 2000)).toBe(1)
    expect(shotScale(0, 736)).toBe(2)
    expect(shotScale(9000, 1600) * 1600).toBeLessThanOrEqual(4096)
  })
})

describe('the link to a student', () => {
  it('finds them on the live page by number, as the search keeps it in the address', () => {
    expect(studentLink('https://www.schoolforbots.org', '#0012')).toBe('https://www.schoolforbots.org/live/?student=12')
    expect(studentLink('http://localhost:4341', '#1234')).toBe('http://localhost:4341/live/?student=1234')
  })
})

describe('copying', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  it('puts the text on the clipboard', async () => {
    const writeText = vi.fn(async () => undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    expect(await copyText('https://x/live/#club')).toBe(true)
    expect(writeText).toHaveBeenCalledWith('https://x/live/#club')
  })

  it('says it failed when the clipboard refuses and the old way does too', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => Promise.reject(new Error('denied')) }, configurable: true })
    ;(document as unknown as { execCommand: () => boolean }).execCommand = () => false
    expect(await copyText('x')).toBe(false)
    // The selection it made is gone again.
    expect(document.querySelector('textarea')).toBeNull()
  })

  it('the button says what happened for a moment, then its words again; read out too', () => {
    vi.useFakeTimers()
    const b = button({ variant: 'quiet', size: 'sm', label: '复制链接' })
    const live = document.createElement('span')
    flashLabel(b, '已复制', live)
    expect(b.textContent).toBe('已复制')
    expect(live.textContent).toBe('已复制')
    // Pressed again meanwhile: still back to its own words after.
    flashLabel(b, '复制失败', live)
    vi.advanceTimersByTime(FLASH_MS)
    expect(b.textContent).toBe('复制链接')
    expect(live.textContent).toBe('')
  })
})

describe('handing the picture over', () => {
  afterEach(() => vi.restoreAllMocks())
  const blob = new Blob(['png'], { type: 'image/png' })

  const fakeWindow = (o: { coarse: boolean; share?: (d: ShareData) => Promise<void>; canShare?: boolean }) => {
    const clicks: string[] = []
    const doc = document
    const win = {
      document: doc,
      matchMedia: () => ({ matches: o.coarse }),
      navigator: { share: o.share, canShare: o.canShare === undefined ? undefined : () => o.canShare },
      setTimeout: () => 0,
    } as unknown as Window
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicks.push(this.download)
    })
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:x')
    return { win, clicks }
  }

  it('on a computer, a download with its name, even where the system could share', async () => {
    const share = vi.fn(async () => undefined)
    const { win, clicks } = fakeWindow({ coarse: false, share, canShare: true })
    expect(await deliverPicture(blob, 'a.png', win)).toBe('downloaded')
    expect(clicks).toEqual(['a.png'])
    expect(share).not.toHaveBeenCalled()
  })

  it('on a phone that shares files, the share sheet; closing it is not a failure', async () => {
    const share = vi.fn(async () => undefined)
    const { win, clicks } = fakeWindow({ coarse: true, share, canShare: true })
    expect(await deliverPicture(blob, 'a.png', win)).toBe('shared')
    expect(clicks).toEqual([])
    const abort = Object.assign(new Error('closed'), { name: 'AbortError' })
    const closed = fakeWindow({ coarse: true, share: async () => Promise.reject(abort), canShare: true })
    expect(await deliverPicture(blob, 'a.png', closed.win)).toBe('cancelled')
  })

  it('on a phone that cannot share files, or when sharing fails, a download', async () => {
    const none = fakeWindow({ coarse: true, canShare: false, share: async () => undefined })
    expect(await deliverPicture(blob, 'a.png', none.win)).toBe('downloaded')
    const failing = fakeWindow({ coarse: true, canShare: true, share: async () => Promise.reject(new Error('no')) })
    expect(await deliverPicture(blob, 'b.png', failing.win)).toBe('downloaded')
    expect(failing.clicks).toEqual(['b.png'])
  })
})
