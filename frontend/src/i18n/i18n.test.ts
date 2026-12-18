import { describe, expect, it } from 'vitest'
import { ru } from './ru'
import { formatDay } from './format'
import { deviceLocale, translate } from './index'
import { setDevice } from '../test/mockApi'

describe('dictionaries', () => {
  it('translate with parameters and fall back to English for a missing entry', () => {
    expect(translate('ru', 'prefs.useDevice', { zone: 'Asia/Tokyo' })).toContain('Asia/Tokyo')
    const original = ru['common.cancel']
    // @ts-expect-error simulate a missing entry at runtime
    delete ru['common.cancel']
    expect(translate('ru', 'common.cancel')).toBe('Cancel')
    ru['common.cancel'] = original
  })
})

describe('deviceLocale', () => {
  it('picks the first supported language', () => {
    setDevice(['de-DE', 'uk-UA', 'ru'], 'UTC')
    expect(deviceLocale()).toBe('uk')
  })

  it('falls back to English', () => {
    setDevice(['de-DE'], 'UTC')
    expect(deviceLocale()).toBe('en')
  })
})

describe('Intl helpers', () => {
  it('shows the year of a calendar date only outside the current year', () => {
    expect(formatDay('2026-06-05', 'en', '2026-11-22')).toBe('Jun 5')
    expect(formatDay('2025-12-31', 'en', '2026-01-01')).toBe('Dec 31, 2025')
  })
})
