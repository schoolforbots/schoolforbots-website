// The parent's sign-in in the top bar (ParentAccount.astro): checks who is signed in when opened, and shows the link
// in or the address and the way out, and the ways to the questionnaire and to the students' pictures while there are
// any. It follows whatever the page
// learns afterwards (signing in on /login/, a sign-in that ran out). Signing out reloads the page, so whatever showed
// the parent's own state (a poem they liked) is read again.
import { account, checkMenuAccount, parentView, canSignIn, signInHref, seesPortraits, signOut, signOutProblem, sources, watchAccount } from './account'
import { setButtonBusy, setButtonLabel } from '../ui/button'

export function mountParentAccounts(): void {
  const blocks = [...document.querySelectorAll<HTMLElement>('[data-parent-account]')]
  if (!blocks.length) return
  const here = location.pathname + location.search + location.hash
  for (const b of blocks) {
    const link = b.querySelector<HTMLAnchorElement>('[data-account-out]')
    // Back to this page after signing in; not from the sign-in page itself.
    if (link && location.pathname !== '/login/') link.href = signInHref(here)
  }
  if (!canSignIn(location.hostname)) return
  function clear(b: HTMLElement, checking: boolean) {
    b.querySelector<HTMLElement>('[data-account-check]')!.hidden = !checking
    b.querySelector<HTMLElement>('[data-account-email]')!.textContent = ''
    for (const link of b.querySelectorAll<HTMLElement>('[data-account-questionnaire], [data-account-portrait]')) link.hidden = true
  }
  watchAccount((a) => {
    for (const b of blocks) {
      b.querySelector<HTMLElement>('[data-account-check]')!.hidden = true
      b.querySelector<HTMLElement>('[data-account-out]')!.hidden = a.signedIn
      const card = b.querySelector<HTMLElement>('[data-account-in]')!
      card.hidden = !a.signedIn
      for (const e of b.querySelectorAll('[data-account-email]')) e.textContent = a.signedIn ? a.email : ''
      const questionnaire = b.querySelector<HTMLElement>('[data-account-questionnaire]')
      if (questionnaire) questionnaire.hidden = !(a.signedIn && a.questionnaire)
      const portrait = b.querySelector<HTMLElement>('[data-account-portrait]')
      if (portrait) {
        portrait.hidden = !seesPortraits(a)
        setButtonLabel(portrait, a.portraits?.open ? '交形象图' : '管理形象图')
      }
    }
  })
  let turn = 0
  parentView(() => {
    ++turn
    for (const b of blocks) {
      b.querySelector('details')?.removeAttribute('open')
      const error = b.querySelector('[data-sign-out-problem]')
      if (error) error.textContent = ''
      b.querySelector<HTMLElement>('[data-account-out]')!.hidden = false
      b.querySelector<HTMLElement>('[data-account-in]')!.hidden = true
      clear(b, false)
    }
  }, () => void account(sources()), () => {
    for (const b of blocks) clear(b, true)
    return () => {} // The account watcher supplies the new menu.
  })
  for (const b of blocks) {
    // Wide: the account is a disclosure. Narrow: it lives inside the navigation
    // disclosure. Observe the open attribute before paint, not the later toggle
    // event. This also covers Enter, Space and a quick close and reopen.
    const checking = b.querySelector<HTMLElement>('[data-account-check]')!
    const card = b.querySelector<HTMLElement>('[data-account-in]')!
    const details = b.querySelector('details')
    const menu = details ?? b.closest('details')
    const observer = new MutationObserver(() => {
      if (!menu?.open) return
      checkMenuAccount()
    })
    if (menu) observer.observe(menu, { attributes: true, attributeFilter: ['open'] })
    const out = b.querySelector<HTMLElement>('[data-sign-out]')
    const problem = b.querySelector<HTMLElement>('[data-sign-out-problem]')
    out?.addEventListener('click', async () => {
      if (!checking.hidden || card.hidden) return
      if (problem) problem.textContent = ''
      setButtonBusy(out, true)
      const leaving = signOut()
      const mine = turn
      const done = await leaving
      setButtonBusy(out, false)
      if (done.kind === 'ok') return location.reload()
      const who = await account()
      if (mine !== turn) return
      if (!who.signedIn && who.verifyAgain) return location.assign(signInHref(here))
      if (!who.signedIn && !who.unreachable) return location.reload()
      if (problem) problem.textContent = signOutProblem(done)
      if (who.signedIn) {
        details?.setAttribute('open', '')
        observer.takeRecords() // Already verified after the refusal. Keep focus on the retry button.
        out.focus()
      }
    })
    // The card closes on a click elsewhere, or Escape.
    if (!details) continue
    document.addEventListener('click', (e) => {
      if (details.open && !details.contains(e.target as Node)) details.open = false
    })
    details.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && details.open) {
        details.open = false
        details.querySelector('summary')?.focus()
      }
    })
  }
}
