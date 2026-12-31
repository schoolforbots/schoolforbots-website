// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest'
import { logoutBarrier } from '../../../src/lib/parent/logout'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  localStorage.clear()
})

it('keeps independent exits across reloads and never expires an abandoned one into permission', () => {
  vi.useFakeTimers()
  const sender = logoutBarrier(vi.fn(), vi.fn(), vi.fn())
  const first = sender.begin(500)
  sender.begin(1000)
  const protect = vi.fn()
  const other = logoutBarrier(protect, vi.fn(), vi.fn())
  other.sync()
  other.sync()
  expect(protect).toHaveBeenCalledTimes(2)
  first('refused')
  other.sync()
  expect(other.pending()).toBe(true)
  vi.advanceTimersByTime(2001)
  expect(other.pending()).toBe(false)
  expect(other.uncertain()).toBe(true)
  const fresh = logoutBarrier(vi.fn(), vi.fn(), vi.fn())
  fresh.sync()
  expect(fresh.uncertain()).toBe(true)
  fresh.verified()
  other.sync()
  expect(other.uncertain()).toBe(false)
  expect(localStorage.length).toBe(0)
})

it('uses anonymous channel signals without storage and needs a new login after a lost result', () => {
  vi.stubGlobal('localStorage', undefined)
  const other = logoutBarrier(vi.fn(), vi.fn(), vi.fn())
  const send = vi.fn((signal: Parameters<typeof other.receive>[0]) => other.receive(signal))
  const finish = logoutBarrier(vi.fn(), vi.fn(), send).begin(1000)
  const { key, value } = send.mock.calls[0][0]
  expect(key).toMatch(/^sfb-signing-out:[0-9a-f-]{36}$/)
  expect(value).toMatch(/^\d+$/)
  expect(other.pending()).toBe(true)
  finish('unknown')
  expect(send).toHaveBeenLastCalledWith({ key, value: 'unknown' })
  expect(other.pending()).toBe(false)
  expect(other.uncertain()).toBe(true)
  other.acceptSignIn()
  expect(other.uncertain()).toBe(false)
})
