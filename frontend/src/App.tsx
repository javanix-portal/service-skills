import { useQueryClient } from '@tanstack/react-query'
import { lazy, Suspense, useEffect } from 'react'
import { markSessionEnded } from '@javanix-portal/widgets'
import { onUnauthorized } from './api/client'
import { errorKey } from './api/problems'
import { LoginPage } from './features/identity/LoginPage'
import { ME_KEY, useMe } from './features/identity/queries'
import { useSettings, type UserSettings } from './features/settings/queries'
import { SettingsPage } from './features/settings/SettingsPage'
import { useTimezoneDetection } from './features/settings/useTimezoneDetection'
import { LocaleProvider, deviceLocale, useT } from './i18n'
import { navigate, useLocation } from './router'
import { Shell } from './features/shell/Shell'

// the map and its layout are only loaded for the tree screen, not for settings or sign-in
const TreePage = lazy(() => import('./features/tree/TreePage').then((m) => ({ default: m.TreePage })))

function Loading() {
  const t = useT()
  return (
    <p role="status" className="text-muted p-4">
      {t('common.loading')}
    </p>
  )
}

/** Signed-in routes: the tree at `/`, settings at `/settings`; anything unknown lands on `/`. */
function SignedIn({
  name,
  avatarUrl,
  settings,
  settingsError,
}: {
  name: string
  avatarUrl?: string | null
  settings: UserSettings | undefined
  settingsError: unknown
}) {
  const { path } = useLocation()
  useTimezoneDetection(settings)
  const known = path === '/' || path === '/settings'
  useEffect(() => {
    if (!known) navigate('/', true)
  }, [known])
  return (
    <Shell name={name} avatarUrl={avatarUrl} timeZone={settings?.timezone}>
      {path === '/settings' ? (
        <SettingsPage name={name} avatarUrl={avatarUrl} settings={settings} settingsError={settingsError} />
      ) : (
        <Suspense fallback={<Loading />}>
          <TreePage timeZone={settings?.timezone} />
        </Suspense>
      )}
    </Shell>
  )
}

function Retry({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const t = useT()
  return (
    <main className="safe-pad mx-auto flex min-h-dvh max-w-xl flex-col justify-center gap-4 px-4">
      <p role="alert">{t(errorKey(error))}</p>
      <button type="button" className="border-line bg-surface min-h-11 rounded-xl border px-4" onClick={onRetry}>
        {t('common.retry')}
      </button>
    </main>
  )
}

export default function App() {
  const qc = useQueryClient()
  const me = useMe()
  const { path, search } = useLocation()
  // the stored user locale once settings have loaded; the device locale before, when signed out and when they fail
  const settings = useSettings(me.data != null)
  const locale = (me.data ? settings.data?.locale : undefined) ?? deviceLocale()

  useEffect(() => {
    document.documentElement.lang = locale
  }, [locale])

  useEffect(() => {
    onUnauthorized(() => {
      // a 401 for someone who was signed in is the end of the session: say so on the sign-in screen
      if (qc.getQueryData(ME_KEY)) markSessionEnded()
      qc.setQueryData(ME_KEY, null)
    })
  }, [qc])

  let content
  if (me.isPending) content = null
  else if (me.isError) content = <Retry error={me.error} onRetry={() => void me.refetch()} />
  else if (me.data === null) content = <LoginPage failed={path === '/login' && search.has('error')} />
  else
    content = (
      <SignedIn
        name={me.data.displayName}
        avatarUrl={me.data.avatarUrl}
        settings={settings.data}
        settingsError={settings.error}
      />
    )

  return <LocaleProvider locale={locale}>{content}</LocaleProvider>
}
