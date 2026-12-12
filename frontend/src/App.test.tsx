import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import App from './App'
import { ADA, mockApi, setDevice, type MockOptions } from './test/mockApi'

function renderApp() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 60_000 } } })
  return render(
    <QueryClientProvider client={client}>
      <App />
    </QueryClientProvider>,
  )
}

/** Opens the app signed in and waits until the settings sections are on screen. */
async function openSettings(options: MockOptions = {}, device: [string[], string] = [['en-US'], 'UTC']) {
  setDevice(...device)
  window.history.replaceState(null, '', '/settings')
  const api = mockApi(options)
  const view = renderApp()
  await screen.findByLabelText(/^(Language|Мова|Язык)$/)
  return { api, view }
}

function stubAssign() {
  const assign = vi.fn()
  vi.stubGlobal('location', { ...window.location, assign })
  return assign
}

const wait = () => new Promise((resolve) => setTimeout(resolve, 30))

describe('login page', () => {
  it('shows only the login page to a signed-out visitor', async () => {
    mockApi({ me: null })
    renderApp()
    const button = await screen.findByRole('link', { name: 'Sign in' })
    expect(button.getAttribute('href')).toBe('/oauth2/authorization/idp')
    expect(screen.queryByText('Settings')).toBeNull()
    expect(screen.queryByRole('navigation')).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('links the portal privacy policy and terms from the sign-in card', async () => {
    mockApi({
      me: null,
      appsUrl: 'https://portal.example/apps.json',
      portal: { privacyUrl: 'https://portal.example/privacy', termsUrl: 'https://portal.example/terms' },
    })
    renderApp()
    const nav = await screen.findByRole('navigation', { name: 'Legal' })
    expect(within(nav).getByRole('link', { name: 'Privacy Policy' }).getAttribute('href')).toBe(
      'https://portal.example/privacy',
    )
  })

  it('shows a faded, inert preview of the sample tree that screen readers skip and that calls nothing', async () => {
    const api = mockApi({ me: null })
    const { container } = renderApp()
    await screen.findByRole('link', { name: 'Sign in' })
    const preview = await waitFor(() => {
      const el = container.querySelector('[aria-hidden="true"][inert]')
      expect(el?.querySelector('[data-item-id]') ?? null).not.toBeNull()
      return el as HTMLElement
    })
    expect(preview.textContent).toContain('Aikido')
    // only the sign-in card is exposed; the preview's buttons are hidden from the accessibility tree
    expect(screen.getAllByRole('link').map((l) => l.textContent)).toEqual(['Sign in'])
    expect(screen.queryByRole('button')).toBeNull()
    expect(screen.queryByRole('navigation')).toBeNull()
    // the sign-in card reads the apps.json address (public) for its legal links
    expect(api.calls.map((c) => `${c.method} ${c.path}`).sort()).toEqual(['GET /api/v1/me', 'GET /api/v1/portal'])
  })

  it('shows one generic message after a failed login', async () => {
    mockApi({ me: null })
    window.history.replaceState(null, '', '/login?error')
    renderApp()
    expect((await screen.findByRole('alert')).textContent).toBe('Sign-in did not work. Please try again.')
    expect(screen.getByRole('link', { name: 'Sign in' })).toBeTruthy()
  })

  it('is in Russian on a Russian device when nobody is signed in', async () => {
    setDevice(['ru-RU', 'en'], 'UTC')
    mockApi({ me: null })
    renderApp()
    expect(await screen.findByRole('link', { name: 'Войти' })).toBeTruthy()
  })

  it('sends a signed-in visitor on /login to the tree', async () => {
    mockApi()
    window.history.replaceState(null, '', '/login')
    renderApp()
    await screen.findByRole('heading', { name: 'Skill Tree' })
    await waitFor(() => expect(window.location.pathname).toBe('/'))
  })
})

describe('language of system text', () => {
  it('switches to Ukrainian at once and stores it', async () => {
    const { api } = await openSettings()
    fireEvent.change(screen.getByLabelText('Language'), { target: { value: 'uk' } })
    expect(await screen.findByRole('heading', { name: 'Налаштування' })).toBeTruthy()
    await waitFor(() => expect(api.patches()).toContainEqual({ locale: 'uk' }))
    expect(api.count('GET', '/api/v1/me')).toBe(1)
  })

  it('sets the html lang from the active locale and follows a change', async () => {
    await openSettings()
    expect(document.documentElement.lang).toBe('en')
    fireEvent.change(screen.getByLabelText('Language'), { target: { value: 'uk' } })
    await waitFor(() => expect(document.documentElement.lang).toBe('uk'))
  })

  it('leaves user-entered data as typed (the name in the profile menu of the wide shell)', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      media: query,
      matches: !query.includes('80rem'),
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }))
    await openSettings()
    fireEvent.change(screen.getByLabelText('Language'), { target: { value: 'ru' } })
    await screen.findByRole('heading', { name: 'Настройки' })
    expect(screen.getByRole('button', { name: `Аккаунт: ${ADA.displayName}` })).toBeTruthy()
  })

  it('uses the stored locale over the device locale once settings are loaded', async () => {
    await openSettings({ settings: { locale: 'uk' } }, [['ru-RU'], 'UTC'])
    expect(screen.getByRole('heading', { name: 'Налаштування' })).toBeTruthy()
  })

  it('keeps the device locale and shows an error when settings fail to load', async () => {
    setDevice(['ru-RU'], 'UTC')
    window.history.replaceState(null, '', '/settings')
    mockApi({ settingsStatus: 500 })
    renderApp()
    expect((await screen.findByRole('alert')).textContent).toBe('Что-то пошло не так. Попробуйте ещё раз.')
    expect(screen.getByRole('heading', { name: 'Настройки' })).toBeTruthy()
  })

  it('names each language in its own language', async () => {
    await openSettings()
    const names = Array.from((screen.getByLabelText('Language') as HTMLSelectElement).options).map((o) => o.textContent)
    expect(names).toEqual(['English', 'Русский', 'Українська'])
  })
})

describe('settings screen', () => {
  it('shows the sections in order', async () => {
    await openSettings()
    const titles = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)
    expect(titles).toEqual(['Language and timezone', 'About', 'Account data'])
  })

  it('navigates to the end-session URL from the logout answer and drops the cache', async () => {
    const { api } = await openSettings({ logoutRedirect: 'https://idp.example/logout?id_token_hint=x' })
    const assign = stubAssign()
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))
    await waitFor(() => expect(assign).toHaveBeenCalledWith('https://idp.example/logout?id_token_hint=x'))
    expect(api.count('POST', '/api/v1/auth/logout')).toBe(1)
  })

  it.each(['csrf', 'network'] as const)('stays signed in and offers a retry when logout fails (%s)', async (fails) => {
    const options: MockOptions = { logoutFails: fails }
    const { api } = await openSettings(options)
    const assign = stubAssign()
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))
    expect((await screen.findByRole('alert')).textContent).toBe('Could not sign out. Please try again.')
    expect(assign).not.toHaveBeenCalled()
    expect(screen.getByRole('heading', { name: 'Settings' })).toBeTruthy()

    options.logoutFails = undefined
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))
    await waitFor(() => expect(assign).toHaveBeenCalledWith('/'))
    expect(api.count('POST', '/api/v1/auth/logout')).toBe(2)
  })

  it('has no account block; on a phone a Back link comes first and Sign out last', async () => {
    await openSettings()
    expect(screen.queryByRole('heading', { name: 'Account' })).toBeNull()
    const back = screen.getByRole('link', { name: 'Back to the tree' })
    const h1 = screen.getByRole('heading', { level: 1, name: 'Settings' })
    expect(back.compareDocumentPosition(h1) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    const buttons = screen.getAllByRole('button')
    expect(buttons.at(-1)?.textContent).toBe('Sign out')
  })

  it('signs out, sending the CSRF token on the POST only', async () => {
    document.cookie = 'XSRF-TOKEN=tok123'
    const { api } = await openSettings()
    const assign = stubAssign()
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))
    await waitFor(() => expect(assign).toHaveBeenCalledWith('/'))
    const post = api.calls.find((c) => c.method === 'POST')!
    expect(post.path).toBe('/api/v1/auth/logout')
    expect(post.headers.get('X-XSRF-TOKEN')).toBe('tok123')
    expect(api.calls.find((c) => c.method === 'GET')!.headers.get('X-XSRF-TOKEN')).toBeNull()
  })
})

describe('timezone detection', () => {
  it('stores the device zone for a new user', async () => {
    const { api } = await openSettings({}, [['en-US'], 'Europe/Kyiv'])
    await waitFor(() => expect(api.patches()).toContainEqual({ timezone: 'Europe/Kyiv' }))
    await waitFor(() => expect((screen.getByLabelText('Timezone') as HTMLSelectElement).value).toBe('Europe/Kyiv'))
  })

  it('keeps another stored zone and sends nothing', async () => {
    const { api } = await openSettings({ settings: { timezone: 'Europe/London' } }, [['en-US'], 'Asia/Tokyo'])
    await wait()
    expect(api.patches()).toEqual([])
    expect((screen.getByLabelText('Timezone') as HTMLSelectElement).value).toBe('Europe/London')
  })

  it("uses the device's timezone on request", async () => {
    const { api } = await openSettings({ settings: { timezone: 'Europe/London' } }, [['en-US'], 'Asia/Tokyo'])
    fireEvent.click(screen.getByRole('button', { name: "Use this device's timezone (Asia/Tokyo)" }))
    await waitFor(() => expect(api.patches()).toContainEqual({ timezone: 'Asia/Tokyo' }))
    await waitFor(() => expect(screen.queryByRole('button', { name: /Use this device/ })).toBeNull())
  })

  it('does not undo an explicit UTC choice on the same device', async () => {
    const device: [string[], string] = [['en-US'], 'Europe/Kyiv']
    const { api, view } = await openSettings({ settings: { timezone: 'Europe/Kyiv' } }, device)
    fireEvent.change(screen.getByLabelText('Timezone'), { target: { value: 'UTC' } })
    await waitFor(() => expect(api.settings.timezone).toBe('UTC'))
    view.unmount()
    const before = api.patches().length
    renderApp()
    await screen.findByLabelText('Language')
    await wait()
    expect(api.patches().length).toBe(before)
    expect(api.settings.timezone).toBe('UTC')
  })

  it('rolls back and explains when the zone is rejected', async () => {
    const { api } = await openSettings({ settings: { timezone: 'Europe/London' } }, [['en-US'], 'Europe/London'])
    const original = globalThis.fetch
    vi.stubGlobal('fetch', async (request: Request) =>
      request.method === 'PATCH'
        ? new Response(JSON.stringify({ title: 'v', status: 400, code: 'validation' }), {
            status: 400,
            headers: { 'Content-Type': 'application/problem+json' },
          })
        : original(request),
    )
    fireEvent.change(screen.getByLabelText('Timezone'), { target: { value: 'Asia/Tokyo' } })
    expect((await screen.findByRole('alert')).textContent).toBe('The value is not valid.')
    expect((screen.getByLabelText('Timezone') as HTMLSelectElement).value).toBe('Europe/London')
    expect(api.settings.timezone).toBe('Europe/London')
  })
})

describe('legal links in settings', () => {
  it('adds the portal privacy and terms rows to About', async () => {
    await openSettings({
      appsUrl: 'https://portal.example/apps.json',
      portal: { privacyUrl: 'https://portal.example/privacy', termsUrl: 'https://portal.example/terms' },
    })
    const about = within(screen.getByRole('region', { name: 'About' }))
    expect((await about.findByRole('link', { name: /Terms of Use/ })).getAttribute('href')).toBe(
      'https://portal.example/terms',
    )
  })
})

describe('about and versions', () => {
  it('shows the frontend and the server version with commit', async () => {
    await openSettings({ info: { version: '1.2.3', commit: 'abc1234' } })
    const about = within(screen.getByRole('region', { name: 'About' }))
    expect(about.getByText('Version').nextElementSibling?.textContent).toBe('Skill Tree dev')
    await waitFor(() =>
      expect(about.getByText('Server version').nextElementSibling?.textContent).toBe('1.2.3 (abc1234)'),
    )
  })
})

describe('account data', () => {
  async function confirmDelete(options: MockOptions = {}) {
    const opened = await openSettings(options)
    const assign = stubAssign()
    fireEvent.click(screen.getByRole('button', { name: 'Delete account' }))
    return { ...opened, assign, confirm: screen.getByRole('button', { name: 'Delete' }) as HTMLButtonElement }
  }

  it('shows the portal-wide text in the dialog', async () => {
    await openSettings()
    fireEvent.click(screen.getByRole('button', { name: 'Delete account' }))
    const text = screen.getByRole('dialog').textContent ?? ''
    expect(text).toContain('whole Javanix portal')
    expect(text).toContain('RWX, Skill Tree, Pin-map')
    expect(text).toContain('only this app')
  })

  it('posts /account/delete with the CSRF header, follows the redirect and stays busy', async () => {
    document.cookie = 'XSRF-TOKEN=tok123'
    const { api, assign, confirm } = await confirmDelete({ deleteRedirect: 'https://portal.example/goodbye' })
    fireEvent.click(confirm)
    await waitFor(() => expect(assign).toHaveBeenCalledWith('https://portal.example/goodbye'))
    fireEvent.click(confirm)
    await wait()
    expect(api.count('POST', '/account/delete')).toBe(1)
    expect(api.calls.find((c) => c.path === '/account/delete')?.headers.get('X-XSRF-TOKEN')).toBe('tok123')
    expect(assign).toHaveBeenCalledTimes(1)
    expect(confirm.disabled).toBe(true)
    expect(screen.getByRole('dialog')).toBeTruthy()
    expect(api.count('DELETE', '/api/v1/me')).toBe(0)
  })

  it('goes to / when the redirect is null', async () => {
    const { assign, confirm } = await confirmDelete({ deleteRedirect: null })
    fireEvent.click(confirm)
    await waitFor(() => expect(assign).toHaveBeenCalledWith('/'))
  })

  it('goes to / when the redirect is not http(s) or same-origin', async () => {
    const { assign, confirm } = await confirmDelete({ deleteRedirect: 'javascript:alert(1)' })
    fireEvent.click(confirm)
    await waitFor(() => expect(assign).toHaveBeenCalledWith('/'))
  })

  it('keeps the dialog open with an error on failure and allows a retry', async () => {
    const options: MockOptions = { deleteFails: true, deleteRedirect: null }
    const { api, assign, confirm } = await confirmDelete(options)
    fireEvent.click(confirm)
    expect(await screen.findByText('Could not delete the account. Nothing was deleted; try again.')).toBeTruthy()
    expect(assign).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog')).toBeTruthy()
    await waitFor(() => expect(confirm.disabled).toBe(false))
    options.deleteFails = false
    fireEvent.click(confirm)
    await waitFor(() => expect(assign).toHaveBeenCalledWith('/'))
    expect(api.count('POST', '/account/delete')).toBe(2)
  })

  it('shows the portal-wide deletion text in Russian', async () => {
    await openSettings({ settings: { locale: 'ru' } })
    fireEvent.click(screen.getByRole('button', { name: 'Удалить аккаунт' }))
    expect(screen.getByRole('dialog').textContent).toContain('во всём портале Javanix')
  })

  it('deletes nothing when cancelled', async () => {
    const { api } = await openSettings()
    fireEvent.click(screen.getByRole('button', { name: 'Delete account' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(api.count('DELETE', '/api/v1/me')).toBe(0)
  })

  it('downloads the export under the server file name', async () => {
    const create = vi.fn(() => 'blob:test')
    const revoke = vi.fn()
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke }))
    const clicked: string[] = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push(this.download)
    })
    await openSettings()
    fireEvent.click(screen.getByRole('button', { name: 'Export my data' }))
    await waitFor(() => expect(clicked).toEqual(['export-2026-11-22.json']))
    expect(create).toHaveBeenCalledOnce()
    expect(revoke).toHaveBeenCalledWith('blob:test')
  })

  it('shows an inline error when the export fails', async () => {
    await openSettings({ exportStatus: 500 })
    fireEvent.click(screen.getByRole('button', { name: 'Export my data' }))
    expect((await screen.findByRole('alert')).textContent).toBe('Something went wrong. Please try again.')
  })
})
