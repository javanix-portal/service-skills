import { PortalLegalLinks, SessionEndedNotice, SignInLink, labelsByLocale } from '@javanix-portal/widgets'
import { lazy, Suspense } from 'react'
import { useLocale, useT } from '../../i18n'
import { useAppsUrl } from '../shell/usePortal'
import { primaryClass } from '../../components/Section'

// a faded picture of the sample tree behind the card; loaded after the first paint, the plain page is the fallback
const SamplePreview = lazy(() => import('./SamplePreview'))

export function LoginPage({ failed }: { failed: boolean }) {
  const t = useT()
  const locale = useLocale()
  const appsUrl = useAppsUrl(true)
  return (
    <>
      <Suspense fallback={null}>
        <SamplePreview />
      </Suspense>
      <main className="safe-pad relative mx-auto flex min-h-dvh max-w-xl flex-col justify-center px-4 py-8">
        <div className="bg-surface border-line flex flex-col gap-6 rounded-2xl border p-6">
          <div>
            <h1 className="text-2xl font-semibold">{t('login.title')}</h1>
            <p className="text-muted mt-2">{t('login.subtitle')}</p>
          </div>
          <SessionEndedNotice
            labels={{ sessionEnded: t('errors.unauthorized') }}
            className="border-line bg-bg rounded-xl border p-3"
          />
          {failed && (
            <p role="alert" className="text-danger">
              {t('login.error')}
            </p>
          )}
          <SignInLink className={`${primaryClass} flex items-center justify-center`}>{t('login.button')}</SignInLink>
          {appsUrl && <PortalLegalLinks appsUrl={appsUrl} labels={labelsByLocale[locale]} className="text-muted" />}
        </div>
      </main>
    </>
  )
}
