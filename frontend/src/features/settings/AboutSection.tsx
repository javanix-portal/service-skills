import { AboutGroup, SettingsMessage, labelsByLocale } from '@javanix-portal/widgets'
import { useLocale, useT } from '../../i18n'
import { useAppsUrl } from '../shell/usePortal'
import { useServerInfo } from './queries'

const SOURCE_URL = 'https://github.com/davydov-vyacheslav/javanix-skills'
const LICENCE = 'AGPL-3.0-or-later'

export const APP_VERSION = import.meta.env.VITE_APP_VERSION || 'dev'

export function AboutSection() {
  const t = useT()
  const locale = useLocale()
  const info = useServerInfo()
  const appsUrl = useAppsUrl(true)
  const server = info.data
  const mismatch = server !== undefined && APP_VERSION !== 'dev' && server.version !== APP_VERSION
  return (
    <AboutGroup
      title={t('about.title')}
      appName="Skill Tree"
      version={APP_VERSION}
      serverVersion={
        server ? (server.commit === 'unknown' ? server.version : `${server.version} (${server.commit})`) : undefined
      }
      serverState={server ? undefined : info.isError ? 'unavailable' : 'loading'}
      licence={LICENCE}
      sourceUrl={SOURCE_URL}
      appsUrl={appsUrl}
      labels={labelsByLocale[locale]}
    >
      {mismatch && <SettingsMessage>{t('about.mismatch')}</SettingsMessage>}
    </AboutGroup>
  )
}
