// The parents' sign-in page (/login/): email, then code, then back where they came from.
import { account, canSignIn, parseCode, parseEmail, requestCode, safeNext, signIn, signOut, signOutProblem, sources, watchAccount } from './account'
import { setButtonLabel } from '../ui/button'

/** How long before the code may be asked for again (the school may hold it longer). */
const RESEND_S = 60

export function mountParentLogin(): void {
  const root = document.querySelector<HTMLElement>('[data-parent-login]')
  if (!root) return
  const src = sources()
  const next = safeNext(new URL(location.href).searchParams.get('next'))
  const steps = Object.fromEntries([...root.querySelectorAll<HTMLElement>('[data-step]')].map((s) => [s.dataset.step!, s]))
  const message = root.querySelector<HTMLElement>('[data-message]')!
  const emailForm = root.querySelector<HTMLFormElement>('[data-email-form]')!
  const codeForm = root.querySelector<HTMLFormElement>('[data-code-form]')!
  const emailInput = emailForm.querySelector('input')!
  const codeInput = codeForm.querySelector('input')!
  const resend = root.querySelector<HTMLButtonElement>('[data-resend]')!
  const signedIn = root.querySelector('[data-signed-in]')!
  const unnamed = signedIn.textContent
  let email = ''
  let timer: number | undefined

  const say = (text: string | null) => {
    message.hidden = !text
    message.textContent = text ?? ''
  }
  const show = (step: 'email' | 'code' | 'done') => {
    for (const [name, el] of Object.entries(steps)) el.hidden = name !== step
    const focus = step === 'email' ? emailInput : step === 'code' ? codeInput : root.querySelector<HTMLElement>('[data-replays-link]')
    focus?.focus()
  }
  const done = (who: string) => {
    signedIn.textContent = `已经用 ${who} 登录。`
    const back = root.querySelector<HTMLAnchorElement>('[data-back]')!
    back.href = next
    setButtonLabel(back, next === '/' ? '回到首页' : '回到原来的页面')
    say(null)
    show('done')
  }
  const countdown = () => {
    let left = RESEND_S
    resend.disabled = true
    window.clearInterval(timer)
    const tick = () => {
      setButtonLabel(resend, left > 0 ? `${left} 秒后可以重新发送` : '重新发送')
      if (left-- <= 0) {
        resend.disabled = false
        window.clearInterval(timer)
      }
    }
    tick()
    timer = window.setInterval(tick, 1000)
  }
  const refused = (status: number, code: string | null) =>
    code === 'resend_too_soon'
      ? '验证码要得太勤了，过一会儿再要。'
      : code === 'code_attempts_exceeded'
        ? '验证码试错太多次了，点"重新发送"再要一个。'
        : status === 429
          ? '请求太频繁了，过一会儿再试。'
          : code === 'forbidden_origin'
            ? '这个网址不能登录，请到 www.schoolforbots.org 登录。'
            : `学校没有接受这次请求（${code ?? status}），过一会儿再试。`

  if (!canSignIn(location.hostname)) {
    say('这是网站的预览，不能登录。请到 www.schoolforbots.org 登录。')
    emailForm.querySelector('button')!.disabled = true
    return
  }

  watchAccount((a) => {
    root.querySelector<HTMLElement>('[data-questionnaire-link]')?.toggleAttribute('hidden', !(a.signedIn && a.questionnaire))
  })
  // Already signed in: say so, with the way back and out.
  void account(src).then((a) => {
    if (a.signedIn) done(a.email)
  })
  // Back to this page as the browser kept it, after signing out or in elsewhere: nobody is named until it is known.
  window.addEventListener('pagehide', () => (signedIn.textContent = unnamed))
  window.addEventListener('pageshow', async (e) => {
    if (!e.persisted) return
    const a = await account(src, true)
    if (a.signedIn) done(a.email)
    else if (!steps.done.hidden) show('email')
  })

  const send = async () => {
    const button = emailForm.querySelector('button')!
    button.disabled = true
    say('正在发送…')
    const a = await requestCode(src, email)
    button.disabled = false
    if (a.kind === 'unreachable') return say('连不上学校，过一会儿再试。')
    if (a.kind === 'refused') return say(refused(a.status, a.code))
    root.querySelector('[data-sent-to]')!.textContent = `验证码已经发到 ${email}，请到邮箱里看一下。`
    say(null)
    show('code')
    countdown()
  }

  emailForm.addEventListener('submit', (e) => {
    e.preventDefault()
    const parsed = parseEmail(emailInput.value)
    if (!parsed) return say('请填一个邮箱地址，比如 name@example.com。')
    email = parsed
    void send()
  })
  resend.addEventListener('click', () => void send())
  root.querySelector('[data-change]')?.addEventListener('click', () => {
    window.clearInterval(timer)
    codeInput.value = ''
    say(null)
    show('email')
  })

  codeForm.addEventListener('submit', async (e) => {
    e.preventDefault()
    const code = parseCode(codeInput.value)
    if (!code) return say('验证码是 6 位数字。')
    const button = codeForm.querySelector('button')!
    button.disabled = true
    say('正在登录…')
    const a = await signIn(src, email, code)
    button.disabled = false
    if (a.kind === 'unreachable') return say('连不上学校，过一会儿再试。')
    if (a.kind === 'refused') {
      if (a.code === 'code_expired' || a.status === 410) return say('验证码过期了，点"重新发送"再要一个。')
      if (a.code === 'code_invalid') return say('验证码不对，再看一下邮件。')
      return say(refused(a.status, a.code))
    }
    // Straight back to where they came from; the page they land on shows them signed in.
    if (next !== '/') return location.assign(next)
    done(email)
  })

  root.querySelector('[data-sign-out]')?.addEventListener('click', async () => {
    say('正在退出…')
    const a = await signOut(src)
    if (a.kind !== 'ok') return say(signOutProblem(a))
    say('已经退出。')
    show('email')
  })
}
