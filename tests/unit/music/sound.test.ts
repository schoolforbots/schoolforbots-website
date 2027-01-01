// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ANSWER_MS, pageSound, type Sound } from '../../../src/lib/music/sound'

/** An <audio> that moves with the clock, and the audio clock itself. */
let element: FakeAudio
let answer: () => Promise<void>
let moves: boolean
class FakeAudio extends EventTarget {
  src = ''
  loop = false
  paused = true
  private place = 0
  private since = 0
  constructor() {
    super()
    element = this
  }
  get currentTime() {
    return this.place + (this.paused || !moves ? 0 : (performance.now() - this.since) / 1000)
  }
  set currentTime(at: number) {
    this.place = at
    this.since = performance.now()
  }
  async play() {
    await answer()
    this.since = performance.now()
    this.paused = false
  }
  pause() {
    this.place = this.currentTime
    this.paused = true
    this.dispatchEvent(new Event('pause'))
  }
}
const context = { resume: vi.fn(async () => {}), suspend: vi.fn(async () => {}) }
const cutOff = vi.fn()
const file = new Blob(['a'])
let sound: Sound

beforeEach(() => {
  vi.useFakeTimers()
  answer = async () => {}
  moves = true
  const node = { connect: (to: unknown) => to }
  const gain = { value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, cancelScheduledValues() {}, cancelAndHoldAtTime() {}, setValueCurveAtTime() {} }
  vi.stubGlobal('Audio', FakeAudio)
  vi.stubGlobal('AudioContext', class {
    resume = context.resume
    suspend = context.suspend
    destination = node
    get currentTime() { return performance.now() / 1000 }
    createGain() { return { ...node, gain } }
    createMediaElementSource() { return node }
  })
  sound = pageSound(cutOff)
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})
/** What became of it within `ms`. */
async function within<T>(ms: number, asked: Promise<T>): Promise<T | Error | 'nothing yet'> {
  let is: T | Error | 'nothing yet' = 'nothing yet'
  asked.then((x) => (is = x), (error: Error) => (is = error))
  await vi.advanceTimersByTimeAsync(ms)
  return is
}

it('says that it plays only when it moves and has reached the ear, from the place asked for', async () => {
  moves = false
  const started = sound.start(file, 42)
  expect(await within(500, started)).toBe('nothing yet')
  moves = true
  expect(await within(300, started)).toBe('playing')
  expect(element.loop).toBe(true)
  expect(sound.position()).toBeGreaterThanOrEqual(42)
})

it('fades before it stops, keeps the place, and nobody is told that it was cut off', async () => {
  await within(300, sound.start(file, 0))
  const stopped = sound.stop(0.3)
  expect(await within(250, stopped)).toBe('nothing yet')
  expect(element.paused).toBe(false)
  await within(100, stopped)
  expect(element.paused).toBe(true)
  expect(context.suspend).toHaveBeenCalled()
  expect(cutOff).not.toHaveBeenCalled()
})

it('a refusal, or no answer at all, asks for another press', async () => {
  answer = () => Promise.reject(new DOMException('', 'NotAllowedError'))
  expect(await within(50, sound.start(file, 0))).toBe('refused')
  answer = () => new Promise(() => {})
  const started = sound.start(file, 0)
  expect(await within(ANSWER_MS - 100, started)).toBe('nothing yet')
  expect(await within(200, started)).toBe('refused')
})

it('a file that cannot be played is an error', async () => {
  answer = () => Promise.reject(new DOMException('', 'NotSupportedError'))
  expect(await within(50, sound.start(file, 0))).toBeInstanceOf(DOMException)
})

it('called off on its way, it never says that it plays', async () => {
  const started = sound.start(file, 0)
  await vi.advanceTimersByTimeAsync(5)
  void sound.stop(0.3)
  expect(await within(1000, started)).toBe('stopped')
  expect(element.paused).toBe(true)
})

it('tells when a media key pauses it, and when it breaks', async () => {
  await within(300, sound.start(file, 0))
  element.pause()
  await vi.advanceTimersByTimeAsync(400)
  expect(cutOff).toHaveBeenLastCalledWith(false)
  await within(300, sound.start(file, 0))
  element.dispatchEvent(new Event('error'))
  expect(cutOff).toHaveBeenLastCalledWith(true)
})

it('the pause of a browser that is about to leave the page is no such key', async () => {
  await within(300, sound.start(file, 0))
  element.pause()
  await vi.advanceTimersByTimeAsync(20)
  void sound.stop(0.3)
  await vi.advanceTimersByTimeAsync(1000)
  // Back again, and played on.
  expect(await within(300, sound.start(file, 3))).toBe('playing')
  await vi.advanceTimersByTimeAsync(1000)
  expect(cutOff).not.toHaveBeenCalled()
})
