// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LEAVING_MS } from '../../../src/lib/music/music'
import { PIECES, type PieceKey } from '../../../src/lib/music/pieces'
import { comeBack, host, leave, NIGHT, NOON, page as open, record, remember, show } from './fixture'

let files: ReturnType<typeof host>
let page: ReturnType<typeof open>
const start = (...args: Parameters<typeof open>) => (page = open(...args))
beforeEach(() => {
  vi.useFakeTimers()
  sessionStorage.clear()
  files = host()
})
afterEach(() => {
  page?.music.dispose()
  show(false)
  vi.unstubAllGlobals()
  vi.useRealTimers()
})
const HOUR = 3600_000
/** A minute before 18:00 in Beijing. */
const BEFORE_DUSK = NOON + 6 * HOUR - 60_000

describe('on and off', () => {
  it('is off and asks for nothing until it is pressed', async () => {
    start()
    await page.run(120_000)
    expect(page.now()).toEqual({ state: 'off', piece: null, failed: false })
    expect(files.asked).toEqual([])
    expect(page.out.heard).toEqual([])
  })

  it('says on only when it is heard, and goes on from where it was turned off', async () => {
    start()
    page.music.press()
    expect(page.now().state).toBe('opening')
    await page.run(140)
    expect(page.now().state).toBe('opening')
    await page.run(20)
    expect(page.now()).toEqual({ state: 'on', piece: 'day', failed: false })
    await page.run(10_000)
    page.music.press()
    expect(page.now().state).toBe('off')
    expect(page.out.fades).toEqual([0.3])
    await page.run(5000)
    page.music.press()
    await page.run(100)
    expect(page.out.heard[1].from).toBeCloseTo(10, 0)
    expect(files.asked).toHaveLength(1)
  })

  it.each([[5, 'on'], [6, 'off']])('pressed %i times it is %s, with one download', async (times, state) => {
    start()
    for (let i = 0; i < times; i++) {
      page.music.press()
      await page.run(150)
    }
    await page.run(1000)
    expect(page.now().state).toBe(state)
    expect(!!page.piece()).toBe(state === 'on')
    expect(files.asked).toHaveLength(1)
  })

  it('stays silent when it was called off before the file came', async () => {
    files.state.delay = 3000
    start()
    page.music.press()
    await page.run(1000)
    page.music.press()
    await page.run(10_000)
    expect(page.now().state).toBe('off')
    expect(page.out.heard).toEqual([])
  })

  it('goes off with a media key', async () => {
    start()
    page.music.press()
    await page.run(200)
    page.out.cutOff(false)
    expect(page.now()).toMatchObject({ state: 'off', failed: false })
  })
})

describe('which piece', () => {
  it.each([
    ['2027-01-14T05:59:00+08:00', 'night'],
    ['2027-01-14T06:00:00+08:00', 'day'],
    ['2027-01-14T17:59:00+08:00', 'day'],
    ['2027-01-14T18:00:00+08:00', 'night'],
  ])('at %s it is %s', async (at, piece) => {
    start({ at: Date.parse(at) })
    page.music.press()
    await page.run(200)
    expect(page.piece()).toBe(piece)
  })

  it('changes at dusk, one after the other and once, from the start', async () => {
    start({ at: BEFORE_DUSK })
    page.music.press()
    await page.run(59_000)
    expect(page.piece()).toBe('day')
    expect(files.asked).toHaveLength(1)
    await page.run(8000)
    expect(page.piece()).toBe('night')
    expect(page.out.heard.at(-1)!.from).toBe(0)
    expect(page.out.fades).toEqual([1])
    expect(page.now()).toEqual({ state: 'on', piece: 'night', failed: false })
    expect(record()).toMatchObject({ on: true, piece: 'night' })
    await page.run(300_000)
    expect(page.out.heard).toHaveLength(2)
  })

  it('keeps the piece of a tour until it is over, also when turned off and on again', async () => {
    start({ at: BEFORE_DUSK, touring: true })
    page.music.press()
    await page.run(90_000)
    expect(page.piece()).toBe('day')
    page.music.press()
    await page.run(1000)
    page.music.press()
    await page.run(200)
    expect(page.piece()).toBe('day')
    show(true)
    await page.run(1000)
    show(false)
    await page.run(200)
    expect(page.piece()).toBe('day')
    page.music.tour(false)
    await page.run(1500)
    expect(page.piece()).toBe('night')
  })

  it('takes the piece of the hour when the first press of a tour comes late', async () => {
    start({ at: BEFORE_DUSK, touring: true })
    await page.run(90_000)
    page.music.press()
    await page.run(200)
    expect(page.piece()).toBe('night')
  })

  it('carries a change through when the tour begins again meanwhile', async () => {
    start({ at: BEFORE_DUSK, touring: true })
    page.music.press()
    await page.run(70_000)
    files.state.delay = 2000
    page.music.tour(false)
    await page.run(500)
    page.music.tour(true)
    await page.run(5000)
    expect(page.piece()).toBe('night')
    expect(page.out.heard).toHaveLength(2)
  })

  it.each([['day', BEFORE_DUSK, 'night'], ['night', BEFORE_DUSK + 12 * HOUR, 'day']])(
    'opened in the last of the %s, it takes the next piece when the hour turns before the file is there',
    async (_, at, piece) => {
      files.state.delay = 5000
      start({ at: at + 58_000 })
      page.music.press()
      await page.run(4000)
      expect(files.asked).toHaveLength(1)
      await page.run(10_000)
      expect(page.out.heard).toHaveLength(1)
      expect(page.piece()).toBe(piece)
    },
  )

  it('off at dusk, it opens with the new piece', async () => {
    start({ at: BEFORE_DUSK })
    page.music.press()
    await page.run(1000)
    page.music.press()
    await page.run(90_000)
    expect(files.asked).toHaveLength(1)
    page.music.press()
    await page.run(300)
    expect(page.piece()).toBe('night')
    expect(page.out.heard.at(-1)!.from).toBe(0)
  })
})

describe('from page to page', () => {
  it('goes on by itself where the last page stopped', async () => {
    remember(true, 'day', 42)
    start()
    expect(page.now().state).toBe('opening')
    await page.run(200)
    expect(page.out.heard[0].from).toBe(42)
    await page.run(3000)
    expect(record().at).toBeGreaterThan(44)
  })

  it('starts the piece of the hour when that is another', async () => {
    remember(true, 'day', 42)
    start({ at: NIGHT })
    await page.run(200)
    expect(page.piece()).toBe('night')
    expect(page.out.heard[0].from).toBe(0)
  })

  it('stays off when it was off, and asks for nothing', async () => {
    remember(false, 'day', 42)
    start()
    await page.run(10_000)
    expect(page.now().state).toBe('off')
    expect(files.asked).toEqual([])
  })

  it.each([
    ['nonsense', '{'],
    ['another version', '{"v":2,"on":true,"piece":"day","at":1}'],
    ['an unknown piece', '{"v":1,"on":true,"piece":"dusk","at":1}'],
    ['no place', '{"v":1,"on":true,"piece":"day","at":-3}'],
  ])('takes %s for off', async (_, text) => {
    sessionStorage.setItem('sfb-campus-music', text)
    start()
    expect(page.now().state).toBe('off')
  })

  it('asks for another press when the browser refuses, and keeps the place', async () => {
    remember(true, 'day', 42)
    start()
    page.out.answer = 'refused'
    await page.run(200)
    expect(page.now().state).toBe('refused')
    expect(record()).toMatchObject({ on: true, piece: 'day', at: 42 })
    page.out.answer = 'playing'
    page.music.press()
    await page.run(200)
    expect(page.out.heard[0].from).toBe(42)
  })

  it('left while opening, keeps the place it was to go on from', async () => {
    remember(true, 'day', 42)
    start()
    await page.run(20)
    leave()
    expect(record()).toMatchObject({ on: true, at: 42 })
    expect(files.asked[0].init.signal!.aborted).toBe(true)
  })

  it('back from the cache, waits for the page left to have written its place, and forgets what it had heard', async () => {
    start({ at: BEFORE_DUSK, touring: true })
    page.music.press()
    await page.run(5000)
    leave()
    expect(page.now().state).toBe('opening')
    await page.run(1000)
    expect(page.out.playing).toBeUndefined()
    vi.setSystemTime(BEFORE_DUSK + 120_000)
    comeBack()
    // The page that was left runs its last lines after this one is back.
    setTimeout(() => remember(true, 'night', 77), 4)
    await page.run(300)
    expect(page.piece()).toBe('night')
    expect(page.out.heard.at(-1)!.from).toBe(77)
  })

  it('back from the cache in a tour, takes the piece of the hour, not the one it had heard', async () => {
    start({ at: BEFORE_DUSK, touring: true })
    page.music.press()
    await page.run(5000)
    leave()
    expect(record()).toMatchObject({ on: true, piece: 'day' })
    vi.setSystemTime(BEFORE_DUSK + 120_000)
    comeBack()
    await page.run(400)
    expect(page.piece()).toBe('night')
    expect(page.out.heard.at(-1)!.from).toBe(0)
  })

  it('back from the cache, is off when it was turned off on the other page', async () => {
    start()
    page.music.press()
    await page.run(5000)
    leave()
    remember(false, 'day', 50)
    comeBack()
    await page.run(300)
    expect(page.now().state).toBe('off')
    expect(page.out.playing).toBeUndefined()
  })
})

describe('out of sight', () => {
  it('is silent, and goes on from its place', async () => {
    start()
    page.music.press()
    await page.run(5000)
    show(true)
    expect(page.out.playing).toBeUndefined()
    await page.run(60_000)
    expect(page.out.heard).toHaveLength(1)
    show(false)
    await page.run(100)
    expect(page.now().state).toBe('on')
    expect(page.out.heard[1].from).toBeCloseTo(4.9, 0)
  })

  it('only downloads when hidden while opening, and the time does not count', async () => {
    files.state.delay = 5000
    start()
    page.music.press()
    await page.run(100)
    show(true)
    await page.run(60_000)
    expect(page.now()).toMatchObject({ state: 'opening', failed: false })
    expect(page.out.heard).toEqual([])
    show(false)
    await page.run(100)
    expect(page.now().state).toBe('on')
  })

  it('has the next piece ready when dusk came meanwhile', async () => {
    start({ at: BEFORE_DUSK })
    page.music.press()
    await page.run(1000)
    show(true)
    await page.run(90_000)
    expect(files.asked.map((a) => a.key)).toEqual(['day', 'night'])
    show(false)
    await page.run(100)
    expect(page.piece()).toBe('night')
    expect(page.out.heard.at(-1)!.from).toBe(0)
  })
})

describe('when the music cannot be had', () => {
  const failed = { state: 'off', failed: true }
  const FAULTS: [string, (key: PieceKey) => Promise<Response>][] = [
    ['404', async () => new Response('', { status: 404 })],
    ['damaged', async (key) => new Response(new Uint8Array(PIECES[key].bytes).fill(1))],
    ['silent', () => new Promise(() => {})],
  ]
  const asked = (key: PieceKey) => files.asked.filter((a) => a.key === key).length
  /** Data in small pieces for as long as the page listens. */
  const trickle = (every: number, most = Infinity) => async (_: unknown, init: RequestInit) => {
    let sent = 0
    let timer: ReturnType<typeof setInterval>
    return new Response(
      new ReadableStream({
        start(to) {
          timer = setInterval(() => sent++ < most && to.enqueue(new Uint8Array(10)), every)
          init.signal!.addEventListener('abort', () => (clearInterval(timer), to.error(new DOMException('', 'AbortError'))))
        },
      }),
    )
  }

  it.each([
    ['404', async () => new Response('', { status: 404 })],
    ['offline', async () => Promise.reject(new TypeError('Failed to fetch'))],
    ['cut short', async () => new Response(new Uint8Array(PIECES.day.bytes - 1))],
    ['damaged in the middle', async () => new Response(new Uint8Array(PIECES.day.bytes).fill(1))],
  ])('%s: off within a second, and a press later it plays', async (_, reply) => {
    files.state.reply = reply
    start()
    page.music.press()
    await page.run(LEAVING_MS + 100)
    expect(page.now()).toMatchObject(failed)
    await page.run(60_000)
    expect(files.asked).toHaveLength(1)
    files.state.reply = undefined
    page.music.press()
    expect(page.now().failed).toBe(false)
    await page.run(200)
    expect(page.now().state).toBe('on')
  })

  it('does not take a damaged file from the browser again', async () => {
    files.state.reply = async () => new Response(new Uint8Array(PIECES.day.bytes).fill(1))
    start()
    page.music.press()
    await page.run(LEAVING_MS + 100)
    files.state.reply = undefined
    page.music.press()
    await page.run(200)
    expect(files.asked.map((a) => a.init.cache)).toEqual(['default', 'reload'])
  })

  it('gives up after 10.5 seconds without any answer', async () => {
    files.state.reply = () => new Promise(() => {})
    start()
    page.music.press()
    await page.run(10_400 + LEAVING_MS)
    expect(page.now().state).toBe('opening')
    await page.run(200)
    expect(page.now()).toMatchObject(failed)
  })

  it('counts from the last data that came', async () => {
    files.state.reply = trickle(1000, 5)
    start()
    page.music.press()
    await page.run(15_400 + LEAVING_MS)
    expect(page.now().state).toBe('opening')
    await page.run(200)
    expect(page.now()).toMatchObject(failed)
  })

  it('gives up after 30 seconds of data without music', async () => {
    files.state.reply = trickle(500)
    start()
    page.music.press()
    await page.run(29_900)
    expect(page.now().state).toBe('opening')
    await page.run(200)
    expect(page.now()).toMatchObject(failed)
  })

  it('a press asks anew instead of waiting for a download that stands still', async () => {
    files.state.reply = () => new Promise(() => {})
    start()
    page.music.press()
    await page.run(5000)
    page.music.press()
    files.state.reply = undefined
    page.music.press()
    await page.run(200)
    expect(page.now().state).toBe('on')
  })

  it('a file the browser cannot play', async () => {
    start()
    page.out.answer = new DOMException('', 'NotSupportedError')
    page.music.press()
    await page.run(LEAVING_MS + 200)
    expect(page.now()).toMatchObject(failed)
  })

  it('at dusk, plays the old piece until the new one is given up, then goes off', async () => {
    start({ at: BEFORE_DUSK })
    page.music.press()
    await page.run(1000)
    files.state.reply = () => new Promise(() => {})
    await page.run(60_000)
    await page.run(files.asked[1].time + 10_400 + LEAVING_MS - performance.now())
    expect(page.piece()).toBe('day')
    await page.run(200)
    expect(page.now()).toMatchObject(failed)
    expect(page.out.playing).toBeUndefined()
    expect(page.out.fades).toEqual([0.3])
    files.state.reply = undefined
    page.music.press()
    await page.run(300)
    expect(page.piece()).toBe('night')
  })

  describe.each(FAULTS)('out of sight at dusk, the new piece %s', (_, reply) => {
    const HIDDEN: [string, () => Promise<void>][] = [
      ['playing', async () => {}],
      ['refused', async () => {
        page.out.answer = 'refused'
        page.music.press()
        page.music.press()
        await page.run(200)
        expect(page.now().state).toBe('refused')
      }],
    ]
    beforeEach(async () => {
      start({ at: BEFORE_DUSK })
      page.music.press()
      await page.run(1000)
    })

    it.each(HIDDEN)('%s before: asks for it once, however long it stays and however often it comes and goes', async (from, prepare) => {
      await prepare()
      files.state.reply = reply
      show(true)
      await page.run(6 * 60_000)
      expect(asked('night')).toBe(1)
      expect(page.now().failed).toBe(false)
      show(false)
      await page.run(12_000)
      const once = from === 'refused' ? 1 : 2
      expect(asked('night')).toBe(once)
      if (from === 'playing') expect(page.now()).toMatchObject(failed)
      for (let i = 0; i < 5; i++) {
        show(!document.hidden)
        await page.run(30_000)
      }
      expect(asked('night')).toBe(once)
      // The visitor asks again: it plays.
      page.out.answer = 'playing'
      files.state.reply = undefined
      show(false)
      page.music.press()
      await page.run(300)
      expect(page.piece()).toBe('night')
      expect(asked('night')).toBe(once + 1)
    })

    it('asks once more when the hour turns to it the next day', async () => {
      files.state.reply = reply
      show(true)
      await page.run(5 * 60_000)
      await page.run(24 * HOUR)
      expect(asked('night')).toBe(2)
      expect(asked('day')).toBe(1)
    })
  })

  describe('a browser that breaks the download off before it says that it leaves', () => {
    /** The download breaks as it does on a reload: with a TypeError, a moment before `pagehide`. */
    let breakOff: () => void
    const breaking = () => new Promise<Response>((_, no) => (breakOff = () => no(new TypeError('network error'))))

    it('while opening: it is still on, and goes on by itself on the next page', async () => {
      files.state.reply = breaking
      start()
      page.music.press()
      await page.run(500)
      breakOff()
      await page.run(1)
      leave()
      await page.run(1000)
      expect(record()).toMatchObject({ on: true })
      page.music.dispose()
      files.state.reply = undefined
      start()
      await page.run(300)
      expect(page.piece()).toBe('day')
    })

    it('while the next piece comes: it is still on, and the new page plays that piece', async () => {
      start({ at: BEFORE_DUSK })
      page.music.press()
      await page.run(55_000)
      files.state.reply = breaking
      await page.run(10_000)
      breakOff()
      await page.run(1)
      leave()
      await page.run(1000)
      expect(record()).toMatchObject({ on: true, piece: 'day' })
      page.music.dispose()
      files.state.reply = undefined
      start({ at: BEFORE_DUSK + 70_000 })
      await page.run(300)
      expect(page.piece()).toBe('night')
    })

    it('without leaving it is a failure like any other', async () => {
      files.state.reply = breaking
      start()
      page.music.press()
      await page.run(500)
      breakOff()
      await page.run(LEAVING_MS + 1)
      expect(page.now()).toMatchObject(failed)
      expect(record()).toMatchObject({ on: false })
    })

    it('a press meanwhile turns it off, without a word about a failure', async () => {
      files.state.reply = breaking
      start()
      page.music.press()
      await page.run(500)
      breakOff()
      await page.run(10)
      page.music.press()
      await page.run(1000)
      expect(page.now()).toMatchObject({ state: 'off', failed: false })
      expect(files.asked).toHaveLength(1)
    })
  })
})
