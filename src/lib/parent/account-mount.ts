// The parent's sign-in in the top bar (ParentAccount.astro): asks the school once who is signed in, and shows the link
// in or the address and the way out, and the ways to the questionnaire and to the students' pictures while there are
// any. It follows whatever the page
// learns afterwards (signing in on /login/, a sign-in that ran out). Signing out reloads the page, so whatever showed
// the parent's own state (a poem they liked) is read again.
import { account, canSignIn, signInHref, seesPortraits, signOut, signOutProblem, sources, watchAccount } from './account'
import { setButtonBusy } from '../ui/button'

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
  watchAccount((a) => {
    for (const b of blocks) {
      b.querySelector<HTMLElement>('[data-account-out]')!.hidden = a.signedIn
      const card = b.querySelector<HTMLElement>('[data-account-in]')!
      card.hidden = !a.signedIn
      if (a.signedIn) for (const e of b.querySelectorAll('[data-account-email]')) e.textContent = a.email
      const questionnaire = b.querySelector<HTMLElement>('[data-account-questionnaire]')
      if (questionnaire) questionnaire.hidden = !(a.signedIn && a.questionnaire)
      const portrait = b.querySelector<HTMLElement>('[data-account-portrait]')
      if (portrait) portrait.hidden = !seesPortraits(a)
    }
  })
  void account(sources())
  // Back to a page the browser kept as it was: somebody may have signed out, or in, meanwhile. So nobody is named from
  // the moment the page is left until the school has said who it is now.
  window.addEventListener('pagehide', () => {
    for (const b of blocks) {
      b.querySelector<HTMLElement>('[data-account-out]')!.hidden = false
      b.querySelector<HTMLElement>('[data-account-in]')!.hidden = true
      for (const e of b.querySelectorAll('[data-account-email]')) e.textContent = ''
    }
  })
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) void account(sources(), true)
  })
  for (const b of blocks) {
    const out = b.querySelector<HTMLElement>('[data-sign-out]')
    const problem = b.querySelector<HTMLElement>('[data-sign-out-problem]')
    out?.addEventListener('click', async () => {
      if (problem) problem.textContent = ''
      setButtonBusy(out, true)
      const done = await signOut()
      if (done.kind === 'ok') return location.reload()
      setButtonBusy(out, false)
      if (problem) problem.textContent = signOutProblem(done)
      if (document.activeElement === document.body) out.focus()
    })
    // The card closes on a click elsewhere, or Escape.
    const details = b.querySelector<HTMLDetailsElement>('details')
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
