// Handing the school a file, with the parent's cookie. `ask` (account.ts) will not do for it: that gives up after five
// seconds and sends only JSON. A slow connection may take minutes, so what counts is not how long it takes but whether
// it still goes on: no answer is `unreachable`
// - when nothing more has gone out for STALL_MS;
// - when everything has, and the school has not answered for ANSWER_MS (it takes up to 24 seconds itself, and the last
//   of the file may still be on its way when the browser says it is out).
import type { Answer } from './account'
import { errorCode } from '../school/error-code'
import { errorDetails } from './account'

export const STALL_MS = 10_000
export const ANSWER_MS = 28_000

export interface UploadOptions {
  /** How much is out, 0 to 1; 1 once all of it is and the school's answer is waited for. */
  onProgress?: (share: number) => void
  /** Gives up: `unreachable`, at once. */
  signal?: AbortSignal
}

export function upload<T>(url: string, file: Blob, o: UploadOptions = {}): Promise<Answer<T>> {
  if (o.signal?.aborted) return Promise.resolve({ kind: 'unreachable' })
  return new Promise((resolve) => {
    const x = new XMLHttpRequest()
    let timer: ReturnType<typeof setTimeout> | undefined
    const wait = (ms: number) => {
      clearTimeout(timer)
      timer = setTimeout(() => x.abort(), ms)
    }
    const end = (a: Answer<T>) => {
      clearTimeout(timer)
      o.signal?.removeEventListener('abort', stop)
      resolve(a)
    }
    const stop = () => x.abort()
    o.signal?.addEventListener('abort', stop)

    x.open('POST', url)
    x.withCredentials = true
    x.setRequestHeader('Content-Type', 'application/octet-stream')
    let sent = 0
    x.upload.addEventListener('progress', (e) => {
      if (e.loaded <= sent) return
      sent = e.loaded
      wait(STALL_MS)
      if (e.lengthComputable && e.total > 0) o.onProgress?.(Math.min(0.99, e.loaded / e.total))
    })
    x.upload.addEventListener('load', () => {
      wait(ANSWER_MS)
      o.onProgress?.(1)
    })
    x.addEventListener('load', () => {
      let json: unknown = null
      try {
        json = x.responseText ? JSON.parse(x.responseText) : null
      } catch {
        json = null
      }
      if (x.status >= 200 && x.status < 300) return end({ kind: 'ok', body: json as T })
      const details = errorDetails(json)
      end({ kind: 'refused', status: x.status, code: errorCode(json), ...(details ? { details } : {}) })
    })
    for (const lost of ['error', 'abort'] as const) x.addEventListener(lost, () => end({ kind: 'unreachable' }))
    wait(STALL_MS)
    x.send(file)
  })
}
