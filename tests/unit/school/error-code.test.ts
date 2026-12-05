import { describe, expect, it } from 'vitest'
import { errorCode } from '../../../src/lib/school/error-code'

describe('the code of a failed answer', () => {
  it('reads the school’s { error: { code, message } }', () => {
    expect(errorCode({ error: { code: 'code_invalid', message: '验证码不对。' } })).toBe('code_invalid')
    expect(errorCode({ error: { code: 'like_closed', message: '', retryAfter: '2026-12-06' } })).toBe('like_closed')
  })

  it('still reads the older { error: "code" } and { code }', () => {
    expect(errorCode({ error: 'code_expired' })).toBe('code_expired')
    expect(errorCode({ code: 'resend_too_soon' })).toBe('resend_too_soon')
  })

  it('is null when there is no code to read', () => {
    for (const body of [null, undefined, '', 'code_invalid', 42, [], {}, { error: {} }, { error: { code: 7 } }, { error: null }, { code: 1 }, { error: { message: 'x' } }]) expect(errorCode(body)).toBeNull()
  })
})
