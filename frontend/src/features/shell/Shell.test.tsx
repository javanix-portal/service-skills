import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import App from '../../App'
import { mockApi, type MockOptions } from '../../test/mockApi'

/** The shell gate is 768 by 480, the expanded sidebar default starts at 1280 wide. */
function viewport(width: number, height = 800) {
  Object.defineProperty(window, 'innerWidth', { value: width, configurable: true })
  vi.stubGlobal('matchMedia', (query: string) => ({
    media: query,
    matches: query.includes('80rem') ? width >= 1280 : width >= 768 && height >= 480,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }))
}

async function open(path: string, width: number, options: MockOptions = {}, height?: number) {
  viewport(width, height)
  window.history.replaceState(null, '', path)
  const api = mockApi(options)
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 60_000 } } })
  render(
    <QueryClientProvider client={client}>
      <App />
    </QueryClientProvider>,
  )
  await waitFor(() => expect(screen.queryByText('Loading…')).toBeNull())
  return api
}

describe('the shell from 768 by 480 up', () => {
  it('shows the root, the branches and Settings in the navigation, the root first and flat, and no branch column', async () => {
    await open('/', 1280)
    const nav = within(await screen.findByRole('navigation', { name: 'Navigation' }))
    await nav.findByRole('link', { name: 'Sport 1 active, 1 overdue' })
    expect(nav.getByRole('link', { name: 'Soft skills' })).toBeTruthy()
    expect(nav.getByRole('link', { name: 'Settings' }).getAttribute('href')).toBe('/settings')
    expect(nav.queryByRole('link', { name: 'Skill Tree' })).toBeNull()
    const links = nav.getAllByRole('link')
    expect(links).toHaveLength(4)
    expect(links.at(0)?.textContent).toContain('Root')
    expect(links.at(0)?.getAttribute('href')).toBe('/')
    // the shell is the branch menu: no second one on the screen
    expect(screen.queryByRole('navigation', { name: 'Branches' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Branches' })).toBeNull()
    expect(screen.getAllByRole('main')).toHaveLength(1)
  })

  it('names the branches in the rail without the counts (the widgets rail drops the spoken badge)', async () => {
    await open('/', 1024)
    const nav = within(await screen.findByRole('navigation', { name: 'Navigation' }))
    await nav.findByRole('link', { name: 'Sport' })
    expect(nav.getAllByRole('link')).toHaveLength(4)
  })

  it('goes to the whole map from the root entry, also from settings, and marks it current', async () => {
    await open('/settings', 1024)
    fireEvent.click(await screen.findByRole('link', { name: 'Root' }))
    await screen.findByRole('heading', { name: 'Skill Tree' })
    expect(window.location.pathname).toBe('/')
    expect(await screen.findByRole('link', { name: 'Root', current: 'page' })).toBeTruthy()
  })

  it('navigates without a page load, except for a modified click', async () => {
    await open('/', 1024)
    const settings = await screen.findByRole('link', { name: 'Settings' })
    fireEvent.click(settings, { ctrlKey: true })
    expect(window.location.pathname).toBe('/')
    fireEvent.click(settings)
    await screen.findByRole('heading', { name: 'Settings' })
    expect(window.location.pathname).toBe('/settings')
    expect(screen.getByRole('link', { name: 'Settings', current: 'page' })).toBeTruthy()
  })

  it('has no phone header and gives the tree a hidden heading and a fixed-height region', async () => {
    await open('/', 1024)
    await screen.findByRole('link', { name: 'Settings' })
    const heading = await screen.findByRole('heading', { name: 'Skill Tree' })
    expect(heading.className).toContain('sr-only')
    expect(heading.parentElement!.className).toContain('overflow-hidden')
    expect(heading.parentElement!.className).toContain('--pw-header-h')
  })

  it('offers the app switcher only when the portal gives an apps url', async () => {
    const without = await open('/', 1024)
    await screen.findByRole('link', { name: 'Settings' })
    expect(without.count('GET', '/api/v1/portal')).toBe(1)
    expect(screen.queryByRole('button', { name: 'Apps' })).toBeNull()
  })

  it('shows the switcher with the configured apps url, a failing apps.json does not break the shell', async () => {
    await open('/', 1024, { appsUrl: 'https://portal.example/apps.json' })
    expect(await screen.findByRole('button', { name: 'Apps' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Settings' })).toBeTruthy()
  })

  it('signs out from the profile menu', async () => {
    const api = await open('/', 1024)
    fireEvent.click(await screen.findByRole('button', { name: 'Account: Ada Lovelace' }))
    const assign = vi.fn()
    vi.stubGlobal('location', { ...window.location, assign })
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Sign out' }))
    await waitFor(() => expect(assign).toHaveBeenCalledWith('/'))
    expect(api.count('POST', '/api/v1/auth/logout')).toBe(1)
  })

  it('uses the Russian shell strings for a Russian user', async () => {
    await open('/', 1024, { settings: { locale: 'ru' } })
    expect(await screen.findByRole('button', { name: 'Аккаунт: Ada Lovelace' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Настройки' })).toBeTruthy()
  })
})

describe('below the shell gate', () => {
  it('still offers the branch list, as the drawer, and never the sidebar', async () => {
    await open('/', 390)
    expect(screen.queryByRole('navigation', { name: 'Navigation' })).toBeNull()
    fireEvent.click(await screen.findByRole('button', { name: 'Branches' }))
    const drawer = await screen.findByRole('dialog', { name: 'Branches' })
    expect(within(drawer).getByRole('button', { name: /^Sport/ })).toBeTruthy()
  })
})

describe('the sidebar', () => {
  const toggle = () => screen.findByRole('button', { name: /navigation/i })

  it('starts as a rail below 1280', async () => {
    await open('/', 1024)
    expect((await toggle()).getAttribute('aria-expanded')).toBe('false')
  })

  it('starts expanded at 1280', async () => {
    await open('/', 1280)
    expect((await toggle()).getAttribute('aria-expanded')).toBe('true')
  })

  it('keeps the explicit choice per device and survives blocked storage', async () => {
    await open('/', 1280)
    fireEvent.click(await toggle())
    expect(localStorage.getItem('skills.sidebar')).toBe('rail')
    expect((await toggle()).getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(await toggle())
    expect(localStorage.getItem('skills.sidebar')).toBe('expanded')
  })

  it('works for the session when storage throws', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    await open('/', 1280)
    fireEvent.click(await toggle())
    expect((await toggle()).getAttribute('aria-expanded')).toBe('false')
  })

  it('uses the stored choice at every width', async () => {
    localStorage.setItem('skills.sidebar', 'expanded')
    await open('/', 800)
    expect((await toggle()).getAttribute('aria-expanded')).toBe('true')
  })
})

describe('the phone layout', () => {
  it('has no widgets chrome and keeps the screen header at 390', async () => {
    const api = await open('/', 390)
    const header = (await screen.findByRole('heading', { name: 'Skill Tree' })).closest('header')!
    expect(within(header).getByRole('link', { name: 'Settings' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Apps' })).toBeNull()
    expect(screen.queryByRole('button', { name: /^Account/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /navigation/i })).toBeNull()
    expect(screen.getAllByRole('main')).toHaveLength(1)
    expect(api.count('GET', '/api/v1/portal')).toBe(0)
  })

  it('also applies to a phone in landscape (wide but short)', async () => {
    await open('/', 844, {}, 390)
    await screen.findByRole('heading', { name: 'Skill Tree' })
    expect(screen.queryByRole('button', { name: /navigation/i })).toBeNull()
  })
})

describe('Settings page chrome', () => {
  it('has neither a Back link, an account block nor a Sign out row where the header and the sidebar exist', async () => {
    await open('/settings', 1024)
    await screen.findByRole('heading', { level: 1, name: 'Settings' })
    expect(screen.queryByRole('link', { name: 'Back to the tree' })).toBeNull()
    expect(screen.queryByRole('heading', { name: 'Account' })).toBeNull()
    const main = within(screen.getByRole('main'))
    expect(main.queryByRole('button', { name: 'Sign out' })).toBeNull()
  })
})

describe('About', () => {
  it('shows the source link and the licence', async () => {
    await open('/settings', 390)
    const link = await screen.findByRole('link', { name: /^Source code/ })
    expect(link.getAttribute('href')).toBe('https://github.com/davydov-vyacheslav/javanix-skills')
    expect(link.getAttribute('target')).toBe('_blank')
    expect(link.getAttribute('rel')).toBe('noopener noreferrer')
    expect(screen.getByText('AGPL-3.0-or-later')).toBeTruthy()
  })
})
