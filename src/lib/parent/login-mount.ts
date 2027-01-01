// The parents' sign-in page (/login/): email, then code, then back where they came from.
import { account, coverParent, waitForAccountCheck, parentView, canSignIn, parseCode, parseEmail, requestCode, safeNext, signIn, signOut, signOutProblem, sources, VERIFY_AGAIN, watchAccount } from './account'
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
  const sentTo = root.querySelector('[data-sent-to]')!
  let turn = 0
  const clear = () => {
    ++turn
    window.clearInterval(timer)
    emailInput.value = codeInput.value = ''
    sentTo.textContent = ''
    signedIn.textContent = unnamed
    for (const step of Object.values(steps)) step.hidden = true
    for (const form of [emailForm, codeForm]) form.querySelector('button')!.disabled = false
    resend.disabled = false
    setButtonLabel(resend, '重新发送')
    say(null)
  }
  const done = (who: string) => {
    clear()
    email = ''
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
  // A parent can leave to read their mail. Keep the pending destination only in the
  // closure for that round trip; never put the previous address or digits back on screen.
  let pending = false
  let generation = 0
  parentView((reason) => {
    if (reason !== 'logout') generation++
    pending = reason === 'away' && (pending || !steps.code.hidden)
    if (!pending) email = ''
    clear()
    root.querySelector<HTMLElement>('[data-questionnaire-link]')?.setAttribute('hidden', '')
  }, () => {
    const mine = turn
    void account(src).then((a) => {
      if (mine !== turn) return
      if (a.signedIn) {
        pending = false
        done(a.email)
      } else if (a.verifyAgain) {
        clear()
        email = ''
        pending = false
        show('email')
        say(VERIFY_AGAIN)
      } else if (a.unreachable) {
        clear()
        email = ''
        pending = false
        show('email')
        say('暂时无法确认登录状态，请稍后再试。')
      } else if (mine !== 0) {
        clear()
        if (pending && email && !a.unreachable) {
          sentTo.textContent = '请填写刚才收到的验证码。'
          show('code')
          countdown()
        } else {
          email = ''
          show('email')
        }
        pending = false
      }
    })
  }, () => coverParent(root))

  // History traversal may restore form values after pageshow, even on a new document.
  window.addEventListener('pageshow', () => {
    requestAnimationFrame(() => {
      if (steps.code.hidden) codeInput.value = ''
      if (steps.email.hidden) emailInput.value = ''
    })
  })

  const send = async () => {
    if (!email) return
    const mine = ++turn
    codeInput.value = ''
    const button = emailForm.querySelector('button')!
    button.disabled = true
    say('正在发送…')
    const a = await requestCode(src, email)
    await waitForAccountCheck()
    if (mine !== turn) return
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
    clear()
    email = ''
    say(null)
    show('email')
  })

  codeForm.addEventListener('submit', async (e) => {
    e.preventDefault()
    if (steps.code.hidden || !email) return
    const code = parseCode(codeInput.value)
    if (!code) return say('验证码是 6 位数字。')
    const button = codeForm.querySelector('button')!
    button.disabled = true
    say('正在登录…')
    const mine = ++turn
    const a = await signIn(src, email, code)
    await waitForAccountCheck()
    if (mine !== turn) return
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
    if (steps.done.hidden) return
    say('正在退出…')
    const leaving = signOut(src)
    const mine = generation
    const a = await leaving
    // A failed logout can still have cleared the cookie. Wait for the same fresh
    // account as the view before describing the outcome; never reinstate the old address.
    const who = await account(src)
    if (mine !== generation || (!who.signedIn && who.verifyAgain)) return
    say(!who.signedIn && !who.unreachable ? '已经退出。' : signOutProblem(a))
  })
}
