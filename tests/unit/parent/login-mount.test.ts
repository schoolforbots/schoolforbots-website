// @vitest-environment happy-dom
// @vitest-environment-options {"url": "http://localhost/login/"}
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mountParentLogin } from '../../../src/lib/parent/login-mount'

const failure = (code: string, message = '') => ({ error: { code, message } })

/* The sign-in page as ParentLogin.astro renders it (only what the script reads). */
function page() {
  document.body.innerHTML = `
    <div data-parent-login>
      <section data-step="email"><form data-email-form><input type="email" /><button type="submit">发验证码</button></form></section>
      <section data-step="code" hidden>
        <p data-sent-to></p>
        <form data-code-form><input type="text" /><button type="submit">登录</button></form>
        <button data-resend>重新发送</button><button data-change>换一个邮箱</button>
      </section>
      <section data-step="done" hidden><p data-signed-in></p><a data-replays-link href="/replays/">看回放</a><a data-questionnaire-link href="/questionnaire/" hidden>填问卷</a><a data-back href="/">回去</a><button data-sign-out>退出登录</button></section>
      <p data-message hidden></p>
    </div>`
}

/** The school, including the account check after a successful login. */
function school(answers: Record<string, [number, unknown]>) {
  let member: unknown
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const path = new URL(String(input)).pathname
      if (path === '/v1/parent/me' && member) return new Response(JSON.stringify(member))
      const [status, body] = answers[path] ?? (path === '/v1/parent/me' ? [401, failure('not_logged_in')] : [404, failure('not_found')])
      if (path === '/v1/parent/login' && status === 200) member = body
      if (path === '/v1/parent/logout') member = undefined
      return new Response(JSON.stringify(body), { status })
    }),
  )
}

const message = () => document.querySelector<HTMLElement>('[data-message]')!
const settle = () => vi.waitFor(() => expect(message().textContent).not.toMatch(/^正在/))

async function submit(form: string, value: string) {
  const f = document.querySelector<HTMLFormElement>(`[data-${form}-form]`)!
  f.querySelector('input')!.value = value
  f.dispatchEvent(new Event('submit', { cancelable: true }))
  await settle()
}

/** Up to the code: the address sent, the code form shown. */
async function toCode() {
  await submit('email', 'name@example.com')
  expect(document.querySelector<HTMLElement>('[data-step="code"]')!.hidden).toBe(false)
}

describe('the sign-in page tells what went wrong by the school’s error code', () => {
  beforeEach(page)
  afterEach(() => vi.unstubAllGlobals())

  it.each([
    ['code_invalid', 400, '验证码不对'],
    ['code_expired', 410, '验证码过期了'],
    ['code_attempts_exceeded', 429, '验证码试错太多次了'],
  ])('a code refused with %s', async (code, status, says) => {
    school({ '/v1/parent/login/code': [200, { sent: true }], '/v1/parent/login': [status, failure(code, '学校的说明')] })
    mountParentLogin()
    await toCode()
    await submit('code', '654321')
    expect(message().hidden).toBe(false)
    expect(message().textContent).toContain(says)
  })

  it.each([
    ['resend_too_soon', 429, '验证码要得太勤了'],
    ['forbidden_origin', 403, '这个网址不能登录'],
  ])('asking for a code refused with %s', async (code, status, says) => {
    school({ '/v1/parent/login/code': [status, failure(code)] })
    mountParentLogin()
    await submit('email', 'name@example.com')
    expect(message().textContent).toContain(says)
  })

  it('an unknown code is named', async () => {
    school({ '/v1/parent/login/code': [400, failure('something_new')] })
    mountParentLogin()
    await submit('email', 'name@example.com')
    expect(message().textContent).toContain('（something_new）')
  })
})

describe('the sign-in page, signed in', () => {
  beforeEach(page)
  afterEach(() => vi.unstubAllGlobals())

  it('shows the last step with the keyboard on 看回放, its one next step', async () => {
    school({ '/v1/parent/login/code': [200, { sent: true }], '/v1/parent/login': [200, { email: 'name@example.com' }] })
    mountParentLogin()
    await toCode()
    await submit('code', '654321')
    expect(document.querySelector<HTMLElement>('[data-step="done"]')!.hidden).toBe(false)
    expect(document.activeElement).toBe(document.querySelector('[data-replays-link]'))
    expect(document.querySelector('[data-back]')!.getAttribute('href')).toBe('/')
  })

  it.each([
    ['open', { questionnaire: { open: true } }, false],
    ['closed', { questionnaire: { open: false } }, true],
    ['a school before the questionnaire', {}, true],
  ])('has the way to the questionnaire only while it is open: %s', async (_, more, hidden) => {
    school({ '/v1/parent/login/code': [200, { sent: true }], '/v1/parent/login': [200, { email: 'name@example.com', ...more }] })
    mountParentLogin()
    await toCode()
    await submit('code', '654321')
    expect(document.querySelector<HTMLElement>('[data-questionnaire-link]')!.hidden).toBe(hidden)
  })

  it('does not restore the old email when logout failed and the fresh check says signed out', async () => {
    school({ '/v1/parent/login/code': [200, { sent: true }], '/v1/parent/login': [200, { email: 'name@example.com' }], '/v1/parent/logout': [500, null] })
    mountParentLogin()
    await toCode()
    await submit('code', '654321')
    document.querySelector<HTMLElement>('[data-sign-out]')!.click()
    await vi.waitFor(() => expect(message().textContent).toBe('已经退出。'))
    expect(document.querySelector<HTMLElement>('[data-step="done"]')!.hidden).toBe(true)
    expect(document.querySelector<HTMLInputElement>('[data-email-form] input')!.value).toBe('')
  })

  it('erases both credentials on logout and starts the next code step blank', async () => {
    school({ '/v1/parent/login/code': [200, { sent: true }], '/v1/parent/login': [200, { email: 'name@example.com' }], '/v1/parent/logout': [200, {}] })
    mountParentLogin()
    await toCode()
    await submit('code', '654321')
    document.querySelector<HTMLElement>('[data-sign-out]')!.click()
    await vi.waitFor(() => expect(message().textContent).toBe('已经退出。'))
    expect(document.querySelector<HTMLInputElement>('[data-email-form] input')!.value).toBe('')
    expect(document.body.textContent).not.toContain('name@example.com')
    await submit('email', 'next@example.com')
    expect(document.querySelector<HTMLInputElement>('[data-code-form] input')!.value).toBe('')
  })
})
