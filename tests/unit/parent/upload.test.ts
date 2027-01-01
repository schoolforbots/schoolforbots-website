// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ANSWER_MS, STALL_MS, upload, type UploadOptions } from '../../../src/lib/parent/upload'

class Fake extends EventTarget {
  static last: Fake
  upload = new EventTarget()
  withCredentials = false
  status = 0
  responseText = ''
  headers: Record<string, string> = {}
  asked: unknown[] = []
  sent: unknown = null
  constructor() {
    super()
    Fake.last = this
  }
  open(...a: unknown[]) {
    this.asked = a
  }
  setRequestHeader(k: string, v: string) {
    this.headers[k] = v
  }
  send(b: unknown) {
    this.sent = b
  }
  abort() {
    this.dispatchEvent(new Event('abort'))
  }
  out(loaded: number, total = 100) {
    this.upload.dispatchEvent(Object.assign(new Event('progress'), { loaded, total, lengthComputable: true }))
  }
  allOut() {
    this.upload.dispatchEvent(new Event('load'))
  }
  answer(status: number, body: string) {
    Object.assign(this, { status, responseText: body })
    this.dispatchEvent(new Event('load'))
  }
}

const file = new Blob(['x'])
/** Begins one; `said` is its answer once there is one. */
function begin(o: UploadOptions = {}) {
  const got = { said: undefined as unknown }
  void upload('https://api.test/x', file, o).then((a) => (got.said = a))
  return got
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('XMLHttpRequest', Fake)
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('handing the school a file', () => {
  it('sends it as it is, with the cookie, and gives the answer', async () => {
    const shares: number[] = []
    const got = begin({ onProgress: (s) => shares.push(s) })
    const x = Fake.last
    expect(x.asked).toEqual(['POST', 'https://api.test/x'])
    expect([x.withCredentials, x.headers['Content-Type'], x.sent]).toEqual([true, 'application/octet-stream', file])
    x.out(50)
    x.out(100)
    x.allOut()
    // All of it out is not said before it is.
    expect(shares).toEqual([0.5, 0.99, 1])
    x.answer(201, '{"id":7}')
    await vi.advanceTimersByTimeAsync(0)
    expect(got.said).toEqual({ kind: 'ok', body: { id: 7 } })
  })

  it('gives a refusal’s code and what comes with it', async () => {
    const got = begin()
    Fake.last.answer(422, '{"error":{"code":"portrait_refused","message":"","reason":"too_short"}}')
    await vi.advanceTimersByTimeAsync(0)
    expect(got.said).toEqual({ kind: 'refused', status: 422, code: 'portrait_refused', details: { reason: 'too_short' } })
    const other = begin()
    Fake.last.answer(502, '<html>')
    await vi.advanceTimersByTimeAsync(0)
    expect(other.said).toMatchObject({ kind: 'refused', status: 502, code: null })
  })

  it('waits as long as it goes on, and gives up once it does not', async () => {
    const got = begin()
    for (let i = 1; i <= 20; i++) {
      await vi.advanceTimersByTimeAsync(STALL_MS - 1)
      Fake.last.out(i)
    }
    // The same again is no progress.
    await vi.advanceTimersByTimeAsync(STALL_MS - 1)
    Fake.last.out(20)
    expect(got.said).toBeUndefined()
    await vi.advanceTimersByTimeAsync(1)
    expect(got.said).toEqual({ kind: 'unreachable' })
  })

  it('gives the school its time once all is out, and no more than 30 seconds', async () => {
    expect(ANSWER_MS).toBeLessThan(30_000)
    const got = begin()
    Fake.last.out(100)
    Fake.last.allOut()
    await vi.advanceTimersByTimeAsync(ANSWER_MS - 1)
    expect(got.said).toBeUndefined()
    await vi.advanceTimersByTimeAsync(1)
    expect(got.said).toEqual({ kind: 'unreachable' })
  })

  it('stops when told to, and does not begin when told before', async () => {
    const stop = new AbortController()
    const got = begin({ signal: stop.signal })
    const x = Fake.last
    stop.abort()
    await vi.advanceTimersByTimeAsync(0)
    expect(got.said).toEqual({ kind: 'unreachable' })
    const never = begin({ signal: stop.signal })
    await vi.advanceTimersByTimeAsync(0)
    expect(never.said).toEqual({ kind: 'unreachable' })
    expect(Fake.last).toBe(x)
  })
})
