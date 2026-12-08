import { SignOutRow, labelsByLocale } from '@javanix-portal/widgets'
import { useLocale, useT } from '../../i18n'
import { useSignOut } from '../identity/queries'

/**
 * Sign out for phones only: from the shell gate up the widgets header has the profile menu (who is signed in, sign
 * out); below it there is no header, so without this row the phone could not sign out.
 */
export function SignOutSection() {
  const t = useT()
  const locale = useLocale()
  const { signOut, failed } = useSignOut()
  return (
    <SignOutRow
      onSignOut={signOut}
      error={failed ? t('account.signOutFailed') : undefined}
      labels={{ ...labelsByLocale[locale], signOut: t('account.signOut') }}
    />
  )
}
