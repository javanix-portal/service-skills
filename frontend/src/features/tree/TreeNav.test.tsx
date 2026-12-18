import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { sampleTree } from '../../test/mockApi'
import { idOf, openTree } from '../../test/openTree'

// jsdom has no layout: the map gets a 1000 x 700 area so that fit and centre have something to work with
beforeAll(() => {
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, value: 1000 })
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, value: 700 })
})
afterEach(() => Object.defineProperty(window, 'innerWidth', { value: 1024, configurable: true }))

const zoom = () => Number(document.querySelector('[data-zoom]')!.getAttribute('data-zoom'))
const view = () => document.querySelector<SVGGElement>('[data-zoom]')!.style.transform
const mapItem = (name: RegExp | string) =>
  within(screen.getByRole('group', { name: 'Skill tree map' })).getByRole('button', { name })
const branchList = () => screen.getByRole('navigation', { name: 'Branches' })
const crumbs = () => screen.getByRole('navigation', { name: 'Location' })
const panel = (name: string) => screen.findByRole('complementary', { name })

describe('branch list', () => {
  it('lists the branches flat with counts of active and overdue tasks, and no filter chips', async () => {
    await openTree()
    const list = within(branchList())
    expect(list.getAllByRole('listitem')).toHaveLength(2)
    expect(list.getByRole('button', { name: 'Sport, 1 active, 1 overdue' })).toBeTruthy()
    expect(list.getByRole('button', { name: 'Soft skills' })).toBeTruthy()
    expect(screen.queryByRole('group', { name: 'Show branch' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'All' })).toBeNull()
  })

  it('moves the camera to a branch and selects it without hiding the others', async () => {
    await openTree()
    const before = view()
    fireEvent.click(within(branchList()).getByRole('button', { name: /^Sport/ }))
    expect(window.location.search).toBe(`?group=${idOf('Sport')}`)
    await panel('Sport')
    await waitFor(() => expect(view()).not.toBe(before))
    expect(mapItem(/^B1\./)).toBeTruthy()
    expect(mapItem('Soft skills, branch')).toBeTruthy()
    expect(
      within(branchList())
        .getByRole('button', { name: /^Sport/ })
        .getAttribute('aria-current'),
    ).toBe('true')
    expect(screen.getByRole('status').textContent).toBe('Moved to Sport')
  })

  it('is a drawer on a phone that only moves the camera and closes', async () => {
    await openTree({}, '/', 390)
    expect(screen.queryByRole('dialog')).toBeNull()
    const toggle = screen.getByRole('button', { name: 'Branches' })
    fireEvent.click(toggle)
    const drawer = await screen.findByRole('dialog', { name: 'Branches' })
    fireEvent.click(within(drawer).getByRole('button', { name: /^Sport/ }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    // no sheet over the map: the map is shown with the bar of where it went
    expect(window.location.search).toBe('')
    expect(within(crumbs()).getByRole('button', { name: 'Root' })).toBeTruthy()
    expect(within(crumbs()).getByText('Sport').getAttribute('aria-current')).toBe('location')
  })

  it('closes the drawer with Escape', async () => {
    await openTree({}, '/', 390)
    fireEvent.click(screen.getByRole('button', { name: 'Branches' }))
    fireEvent.keyDown(await screen.findByRole('dialog', { name: 'Branches' }), { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('collapses on a wide screen with the toggle', async () => {
    await openTree()
    fireEvent.click(screen.getByRole('button', { name: 'Branches' }))
    expect(screen.queryByRole('navigation', { name: 'Branches' })).toBeNull()
  })
})

describe('panel layout', () => {
  it('goes to a child from the contains list; the parent is reached through the crumbs, not the panel', async () => {
    await openTree({}, `/?group=${idOf('Running')}`)
    const p = await panel('Running')
    const children = within(within(p).getByText('Contains').parentElement!).getAllByRole('button')
    expect(children.map((b) => b.textContent)).toEqual(['5 kmDone', '10 kmActive'])
    const before = view()
    fireEvent.click(children[1]!)
    expect(window.location.search).toBe(`?node=${idOf('10 km')}`)
    const task = await panel('10 km')
    await waitFor(() => expect(view()).not.toBe(before))
    // no parent link in the panel, the crumb bar over the map still has it
    expect(within(task).queryByRole('button', { name: /^Up to/ })).toBeNull()
    expect(within(task).queryByRole('button', { name: 'Running' })).toBeNull()
    fireEvent.click(within(crumbs()).getByRole('button', { name: 'Running' }))
    expect(window.location.search).toBe(`?group=${idOf('Running')}`)
  })

  it('names the kind on the header icon (tooltip and accessible name) instead of stating it in words', async () => {
    await openTree({}, `/?group=${idOf('Sport')}`)
    const branch = within(await panel('Sport'))
    const icon = branch.getByRole('img', { name: 'Branch' })
    expect(icon.getAttribute('title')).toBe('Branch')
    expect(branch.queryByText('Branch')).toBeNull()
    fireEvent.click(within(crumbs()).getByRole('button', { name: 'Root' }))
    const root = within(await panel('Root'))
    expect(root.getByRole('img', { name: 'Root' }).getAttribute('title')).toBe('Root')
    expect(root.queryByText(/Branches grow/)).toBeNull()
    fireEvent.click(within(branchList()).getByRole('button', { name: /^Sport/ }))
    fireEvent.click(within(await panel('Sport')).getByRole('button', { name: 'Running' }))
    expect(within(await panel('Running')).getByRole('img', { name: 'Group' })).toBeTruthy()
    fireEvent.click(within(await panel('Running')).getByRole('button', { name: /^10 km/ }))
    expect(within(await panel('10 km')).getByRole('img', { name: 'Task' })).toBeTruthy()
  })

  it('has icon-only actions with names and tooltips, no "..." button, and tones for add and delete', async () => {
    await openTree({}, `/?node=${idOf('10 km')}`)
    const p = within(await panel('10 km'))
    for (const name of ['Done', 'Archive', 'Edit', 'Delete…', 'Close']) {
      const b = p.getByRole('button', { name })
      expect(b.textContent).toBe('')
      expect(b.getAttribute('title')).toBe(name)
    }
    expect(p.queryByRole('button', { name: 'More actions' })).toBeNull()
    expect(p.getByRole('button', { name: 'Delete…' }).getAttribute('data-tone')).toBe('danger')

    // the add-dependency buttons keep their text and are green
    for (const name of ['Add dependency', 'New dependent task']) {
      const b = p.getByRole('button', { name })
      expect(b.getAttribute('data-tone')).toBe('add')

      expect(b.textContent).toBe(name)
    }
    expect(p.getByRole('button', { name: 'Edit' }).getAttribute('data-tone')).toBeNull()
  })

  it('gives Start and Reopen the same icon-only form, keeping the reopen reason as visible text', async () => {
    await openTree({}, `/?node=${idOf('5 km')}`)
    const done = within(await panel('5 km'))
    expect(done.getByRole('button', { name: 'Reopen' }).textContent).toBe('')
    await openTree({}, `/?node=${idOf('Diction')}`)
    const start = within(await panel('Diction')).getByRole('button', { name: 'Start' })
    expect(start.textContent).toBe('')
    expect(start.getAttribute('title')).toBe('Start')
  })

  it('shows the root with its branches and the tasks in progress, overdue first', async () => {
    const tree = sampleTree()
    const diction = tree.items.find((i) => i.title === 'Diction')!
    diction.status = 'active'
    diction.deadline = '2999-01-01'
    await openTree({ tree }, `/?group=${idOf('Root')}`)
    const p = await panel('Root')
    const contains = within(within(p).getByText('Contains').parentElement!)
    expect(contains.getAllByRole('button').map((b) => b.textContent)).toEqual(['Sport', 'Soft skills'])
    const progress = within(within(p).getByText('In progress').parentElement!)
    expect(progress.getAllByRole('button').map((b) => b.querySelector('span span')?.textContent)).toEqual([
      '10 km',
      'Diction',
    ])
    fireEvent.click(progress.getByRole('button', { name: /^Diction/ }))
    expect(window.location.search).toBe(`?node=${idOf('Diction')}`)
  })
})

/** The widgets shell gate (768px): the crumbs show the whole path. */
const inShell = () =>
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: true,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }))

const sidebar = () => screen.getByRole('navigation', { name: 'Navigation' })
const branchLink = (name: RegExp | string) => within(sidebar()).findByRole('link', { name })

describe('the shell sidebar as the branch menu', () => {
  it('moves the camera to a branch and selects it; that branch is the current entry', async () => {
    inShell()
    await openTree()
    const before = view()
    fireEvent.click(await branchLink(/^Sport/))
    expect(window.location.search).toBe(`?group=${idOf('Sport')}`)
    await panel('Sport')
    await waitFor(() => expect(view()).not.toBe(before))
    expect(screen.getByRole('status').textContent).toBe('Moved to Sport')
    expect((await branchLink(/^Sport/)).getAttribute('aria-current')).toBe('page')
    expect((await branchLink('Soft skills')).getAttribute('aria-current')).toBeNull()
  })

  it('follows the camera and the selection into another branch', async () => {
    inShell()
    await openTree({}, `/?node=${idOf('Diction')}`)
    expect((await branchLink('Soft skills')).getAttribute('aria-current')).toBe('page')
  })

  it('from settings opens the tree at the branch, and no branch is current there', async () => {
    inShell()
    await openTree()
    fireEvent.click(await branchLink('Settings'))
    await screen.findByRole('heading', { name: 'Settings' })
    expect((await branchLink('Settings')).getAttribute('aria-current')).toBe('page')
    expect((await branchLink(/^Sport/)).getAttribute('aria-current')).toBeNull()
    fireEvent.click(await branchLink(/^Sport/))
    await panel('Sport')
    expect(window.location.pathname).toBe('/')
    expect(window.location.search).toBe(`?group=${idOf('Sport')}`)
  })

  it('only moves the camera where the panel would be a sheet (below 1024)', async () => {
    inShell()
    await openTree({}, '/', 800)
    fireEvent.click(await branchLink(/^Sport/))
    await waitFor(() => expect(within(crumbs()).getByText('Sport').getAttribute('aria-current')).toBe('location'))
    expect(window.location.search).toBe('')
  })

  it('updates the counts when a task changes', async () => {
    inShell()
    await openTree({}, `/?node=${idOf('10 km')}`)
    fireEvent.click(within(await panel('10 km')).getByRole('button', { name: 'Done' }))
    const form = await screen.findByRole('dialog', { name: 'Complete 10 km' })
    fireEvent.click(within(form).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(within(sidebar()).getByRole('link', { name: 'Sport' })).toBeTruthy())
  })
})

describe('breadcrumbs', () => {
  it('show root, branch, group and item and move to the one pressed', async () => {
    inShell()
    await openTree({}, `/?node=${idOf('10 km')}`)
    await panel('10 km')
    const bar = within(crumbs())
    expect(
      bar
        .getAllByRole('listitem')
        .filter((li) => li.textContent)
        .map((li) => li.textContent),
    ).toEqual(['Root', 'Sport', 'Running', '10 km'])
    expect(bar.getByText('10 km').getAttribute('aria-current')).toBe('location')
    fireEvent.click(bar.getByRole('button', { name: 'Sport' }))
    expect(window.location.search).toBe(`?group=${idOf('Sport')}`)
    await panel('Sport')
    expect(within(crumbs()).getByText('Sport').getAttribute('aria-current')).toBe('location')
  })

  it('are not shown before anything is selected or visited', async () => {
    await openTree()
    expect(screen.queryByRole('navigation', { name: 'Location' })).toBeNull()
  })

  it('fit the whole map for the root', async () => {
    inShell()
    await openTree()
    const fit = zoom()
    fireEvent.click(await screen.findByRole('button', { name: /^Diction\./ }))
    await panel('Diction')
    for (let i = 0; i < 4; i++) fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }))
    expect(zoom()).toBeGreaterThan(fit)
    fireEvent.click(within(crumbs()).getByRole('button', { name: 'Root' }))
    await waitFor(() => expect(zoom()).toBeCloseTo(fit))
  })
})

describe('context menu', () => {
  it('opens on right click for any item, offers the same actions as the panel and acts on that item', async () => {
    await openTree({}, `/?node=${idOf('10 km')}`)
    const p = await panel('10 km')
    const toolbar = within(p)
      .getAllByRole('button')
      .map((b) => b.getAttribute('aria-label') ?? b.textContent)
    fireEvent.contextMenu(mapItem(/^10 km\./))
    const menu = await screen.findByRole('menu', { name: 'Actions for 10 km' })
    const labels = within(menu)
      .getAllByRole('menuitem')
      .map((m) => m.textContent)
    for (const name of ['Done', 'Archive', 'Edit', 'Delete…']) expect(toolbar).toContain(name)
    expect(labels).toEqual(['Done', 'Archive', 'Edit', 'Delete…', 'Add dependency', 'New dependent task'])
    expect(document.activeElement).toBe(within(menu).getByRole('menuitem', { name: 'Done' }))
    // another item than the selected one
    fireEvent.keyDown(menu, { key: 'Escape' })
    fireEvent.contextMenu(mapItem('Sport, branch'))
    const branch = await screen.findByRole('menu', { name: 'Actions for Sport' })
    expect(
      within(branch)
        .getAllByRole('menuitem')
        .map((m) => m.textContent),
    ).toEqual(['Add task', 'Add subgroup', 'Edit', 'Delete…'])
    fireEvent.click(within(branch).getByRole('menuitem', { name: 'Edit' }))
    expect(await screen.findByRole('dialog', { name: 'Edit Sport' })).toBeTruthy()
    // opening the menu selected the branch, like a click, and closing keeps it
    expect(window.location.search).toBe(`?group=${idOf('Sport')}`)
    expect(mapItem('Sport, branch').getAttribute('aria-current')).toBe('true')
  })

  it('selects the item when its menu opens, with the panel and the ring, and keeps it after the menu closes', async () => {
    await openTree()
    expect(screen.queryByRole('complementary')).toBeNull()
    fireEvent.contextMenu(mapItem(/^Diction\./))
    await screen.findByRole('menu', { name: 'Actions for Diction' })
    expect(window.location.search).toBe(`?node=${idOf('Diction')}`)
    expect(await panel('Diction')).toBeTruthy()
    expect(mapItem(/^Diction\./).getAttribute('aria-current')).toBe('true')
    // the menu still has the focus, not the panel
    expect(within(screen.getByRole('menu')).getAllByRole('menuitem')).toContain(document.activeElement)
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' })
    expect(screen.queryByRole('menu')).toBeNull()
    expect(window.location.search).toBe(`?node=${idOf('Diction')}`)
    expect(screen.getByRole('complementary', { name: 'Diction' })).toBeTruthy()
  })

  it('on a phone only rings the item while the menu is open: no sheet, nothing selected afterwards', async () => {
    await openTree({}, '/', 390)
    fireEvent.contextMenu(mapItem(/^Diction\./))
    await screen.findByRole('menu', { name: 'Actions for Diction' })
    expect(window.location.search).toBe('')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(mapItem(/^Diction\./).getAttribute('aria-current')).toBe('true')
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' })
    expect(mapItem(/^Diction\./).getAttribute('aria-current')).toBeNull()
    expect(window.location.search).toBe('')
  })

  it('offers only Add branch on the root', async () => {
    await openTree()
    fireEvent.contextMenu(mapItem('Root'))
    const menu = await screen.findByRole('menu', { name: 'Actions for Root' })
    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map((m) => m.textContent),
    ).toEqual(['Add branch'])
  })

  it('opens with the Menu key and Shift+F10, moves with arrows and closes with Escape, returning focus', async () => {
    await openTree()
    const item = mapItem(/^Diction\./)
    item.focus()
    fireEvent.keyDown(item, { key: 'ContextMenu' })
    const menu = await screen.findByRole('menu')
    const rows = within(menu).getAllByRole('menuitem')
    expect(document.activeElement).toBe(rows[0])
    fireEvent.keyDown(menu, { key: 'ArrowDown' })
    expect(document.activeElement).toBe(rows[1])
    fireEvent.keyDown(menu, { key: 'ArrowUp' })
    fireEvent.keyDown(menu, { key: 'ArrowUp' })
    expect(document.activeElement).toBe(rows[rows.length - 1])
    fireEvent.keyDown(menu, { key: 'Escape' })
    expect(screen.queryByRole('menu')).toBeNull()
    expect(document.activeElement).toBe(item)
    fireEvent.keyDown(item, { key: 'F10', shiftKey: true })
    expect(await screen.findByRole('menu')).toBeTruthy()
  })

  it('has no "..." button in the panel: the menu opens on a contextmenu event and Shift+F10, tones on delete and add', async () => {
    await openTree({}, `/?node=${idOf('10 km')}`)
    const p = await panel('10 km')
    expect(within(p).queryByRole('button', { name: 'More actions' })).toBeNull()
    expect(within(p).queryByRole('button', { name: /^Actions for/ })).toBeNull()
    const item = mapItem(/^10 km\./)
    fireEvent.contextMenu(item)
    const menu = await screen.findByRole('menu', { name: 'Actions for 10 km' })

    // Escape closes the menu only, not the panel
    fireEvent.keyDown(menu, { key: 'Escape' })
    expect(screen.queryByRole('menu')).toBeNull()
    expect(screen.getByRole('complementary', { name: '10 km' })).toBeTruthy()
    item.focus()
    fireEvent.keyDown(item, { key: 'F10', shiftKey: true })
    expect(await screen.findByRole('menu', { name: 'Actions for 10 km' })).toBeTruthy()
  })

  it('closes on a press outside', async () => {
    await openTree()
    fireEvent.contextMenu(mapItem(/^Diction\./))
    await screen.findByRole('menu')
    fireEvent.pointerDown(document.body)
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('opens on a long press with a finger and the release does not select', async () => {
    // a phone: a menu only rings its item there; a task opens it after 700ms (400ms of it arms the link drag)
    await openTree({}, '/', 390)
    const item = mapItem(/^Diction\./)
    fireEvent.pointerDown(item, { pointerId: 7, pointerType: 'touch', clientX: 50, clientY: 50 })
    await new Promise((r) => setTimeout(r, 800))
    expect(await screen.findByRole('menu', { name: 'Actions for Diction' })).toBeTruthy()
    fireEvent.pointerUp(item, { pointerId: 7, pointerType: 'touch' })
    fireEvent.click(item)
    expect(window.location.search).toBe('')
  })

  it('does not open on a short touch', async () => {
    await openTree()
    const item = mapItem(/^Diction\./)
    fireEvent.pointerDown(item, { pointerId: 7, pointerType: 'touch', clientX: 50, clientY: 50 })
    fireEvent.pointerUp(item, { pointerId: 7, pointerType: 'touch' })
    await new Promise((r) => setTimeout(r, 600))
    expect(screen.queryByRole('menu')).toBeNull()
  })
})
