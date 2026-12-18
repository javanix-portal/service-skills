import type { Locale } from './index'

/** A calendar date (`YYYY-MM-DD`, no zone) as "5 Jun", with the year when it is not in the year of `today`. */
export function formatDay(value: string, locale: Locale, today: string): string {
  const year = value.slice(0, 4) === today.slice(0, 4) ? undefined : 'numeric'
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year, timeZone: 'UTC' }).format(
    new Date(value),
  )
}

/** Today's calendar date in a zone (the user's timezone), `YYYY-MM-DD`. */
export function todayIn(timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date())
}
