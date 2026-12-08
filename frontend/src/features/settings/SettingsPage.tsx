import { SettingsGroup, SettingsLayout, SettingsMessage } from '@javanix-portal/widgets'
import { errorKey } from '../../api/problems'
import { Link } from '../../components/Link'
import { useT } from '../../i18n'
import { useShell } from '../shell/useShell'
import { AboutSection } from './AboutSection'
import { DataSection } from './DataSection'
import { PrefsSection } from './PrefsSection'
import type { UserSettings } from './queries'
import { SignOutSection } from './SignOutSection'

interface Props {
  settings: UserSettings | undefined
  settingsError: unknown
}

/**
 * Sections as in the other portal apps: Language and timezone, About, Account data, Sign out. From the shell gate up the
 * header has the profile menu and the sidebar the way back, so the page has neither an account block nor a Back link;
 * the phone layout has no header and no sidebar, so there the page has both (Back first, Sign out last).
 */
export function SettingsPage({ settings, settingsError }: Props) {
  const t = useT()
  const shell = useShell()
  return (
    <SettingsLayout
      title={t('settings.title')}
      back={
        shell ? undefined : (
          <Link to="/" className="text-accent flex min-h-11 items-center font-medium">
            {t('settings.back')}
          </Link>
        )
      }
    >
      {settings ? (
        <PrefsSection settings={settings} />
      ) : settingsError ? (
        <SettingsGroup title={t('prefs.title')}>
          <SettingsMessage>{t(errorKey(settingsError))}</SettingsMessage>
        </SettingsGroup>
      ) : null}
      <AboutSection />
      <DataSection />
      {!shell && <SignOutSection />}
    </SettingsLayout>
  )
}
