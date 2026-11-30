// The parent's sign-in in the top bar (ParentAccount.astro): asks the school once who is signed in, and shows the link
// in or the address and the way out. Signing out reloads the page, so whatever showed the parent's own state (a poem
// they liked) is read again.
import { account, canSignIn, signInHref, signOut, sources } from './account'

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
  void account(sources()).then((a) => {
    for (const b of blocks) {
      b.querySelector<HTMLElement>('[data-account-out]')!.hidden = a.signedIn
      const card = b.querySelector<HTMLElement>('[data-account-in]')!
      card.hidden = !a.signedIn
      if (a.signedIn) for (const e of b.querySelectorAll('[data-account-email]')) e.textContent = a.email
    }
  })
  for (const b of blocks) {
    b.querySelector('[data-sign-out]')?.addEventListener('click', async () => {
      const done = await signOut()
      if (done.kind === 'ok') location.reload()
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
