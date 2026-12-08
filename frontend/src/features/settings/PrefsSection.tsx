import { SelectRow, SettingsAction, SettingsGroup, SettingsMessage } from '@javanix-portal/widgets'
import { errorKey } from '../../api/problems'
import { LANGUAGE_NAMES, LOCALES, useT, type Locale } from '../../i18n'
import { useUpdateSettings, type UserSettings } from './queries'
import { deviceTimeZone, setExplicitUtc, timeZoneOptions } from './timezone'

export function PrefsSection({ settings }: { settings: UserSettings }) {
  const t = useT()
  const update = useUpdateSettings()
  const device = deviceTimeZone()

  function changeTimezone(timezone: string) {
    // an explicit UTC stays UTC on this device: auto-detection must not undo it
    setExplicitUtc(timezone === 'UTC')
    update.mutate({ timezone })
  }

  function useDevice() {
    setExplicitUtc(false)
    update.mutate({ timezone: device })
  }

  return (
    <SettingsGroup title={t('prefs.title')}>
      <SelectRow
        label={t('prefs.language')}
        value={settings.locale}
        onChange={(v) => update.mutate({ locale: v as Locale })}
      >
        {LOCALES.map((l) => (
          <option key={l} value={l} lang={l}>
            {LANGUAGE_NAMES[l]}
          </option>
        ))}
      </SelectRow>
      <SelectRow label={t('prefs.timezone')} value={settings.timezone} onChange={changeTimezone}>
        {timeZoneOptions(settings.timezone).map((zone) => (
          <option key={zone} value={zone}>
            {zone}
          </option>
        ))}
      </SelectRow>
      {device !== settings.timezone && (
        <SettingsAction onClick={useDevice}>{t('prefs.useDevice', { zone: device })}</SettingsAction>
      )}
      {update.isError && <SettingsMessage>{t(errorKey(update.error))}</SettingsMessage>}
    </SettingsGroup>
  )
}
