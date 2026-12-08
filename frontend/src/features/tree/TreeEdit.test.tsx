import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { en } from '../../i18n/en'
import { ru } from '../../i18n/ru'
import { sampleTree, type MockApi } from '../../test/mockApi'
import { idOf, openTree } from '../../test/openTree'

afterEach(() => Object.defineProperty(window, 'innerWidth', { value: 1024, configurable: true }))

const panelOf = (title: string) => screen.findByRole('complementary', { name: title })
const click = (scope: HTMLElement, name: string | RegExp) =>
  fireEvent.click(within(scope).getByRole('button', { name }))
const dialog = (name?: string | RegExp) => screen.findByRole('dialog', { name })
const writes = (api: MockApi, method: string, pathEnd: string) =>
  api.calls.filter((c) => c.method === method && c.path.endsWith(pathEnd))
const status = () => screen.getByRole('status').textContent
const nodeIn = (api: MockApi, title: string) => api.tree.items.find((i) => i.title === title)!

async function openNode(title: string, options: Parameters<typeof openTree>[0] = {}) {
  const api = await openTree(options, `/?node=${idOf(title)}`)
  return { api, panel: await panelOf(title) }
}

describe('create and edit', () => {
  it('saves title, deadline and notes as a whole with the version and shows the saved text', async () => {
    const { api, panel } = await openNode('10 km')
    click(panel, 'Edit')
    const form = await dialog('Edit 10 km')
    fireEvent.change(within(form).getByLabelText('Notes'), { target: { value: 'Pace 6:00' } })
    click(form, 'Save')
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Edit 10 km' })).toBeNull())
    expect(writes(api, 'PATCH', idOf('10 km'))[0]!.body).toEqual({
      title: '10 km',
      deadline: '2026-06-05',
      details: 'Pace 6:00',
      version: 0,
    })
    expect(await within(await panelOf('10 km')).findByText('Pace 6:00')).toBeTruthy()
    expect(status()).toBe('10 km saved')
    expect(api.count('GET', '/api/v1/tree')).toBeGreaterThan(1)
  })

  it('clears the deadline and notes by leaving them out', async () => {
    const { api, panel } = await openNode('10 km')
    click(panel, 'Edit')
    const form = await dialog()
    fireEvent.change(within(form).getByLabelText('Deadline'), { target: { value: '' } })
    click(form, 'Save')
    await waitFor(() => expect(writes(api, 'PATCH', idOf('10 km'))).toHaveLength(1))
    expect(writes(api, 'PATCH', idOf('10 km'))[0]!.body).toEqual({ title: '10 km', version: 0 })
  })

  it('keeps the typed values on a version conflict, reloads the node and saves again with the new version', async () => {
    const { api, panel } = await openNode('10 km')
    click(panel, 'Edit')
    const form = await dialog()
    fireEvent.change(within(form).getByLabelText('Notes'), { target: { value: 'Mine' } })
    nodeIn(api, '10 km').version = 3
    nodeIn(api, '10 km').details = 'Theirs'
    click(form, 'Save')
    expect((await within(form).findByRole('alert')).textContent).toBe(
      'This item was changed elsewhere. It has been refreshed.',
    )
    expect((within(form).getByLabelText('Notes') as HTMLTextAreaElement).value).toBe('Mine')
    await waitFor(() => expect(within(screen.getByRole('complementary')).getByText('Theirs')).toBeTruthy())
    click(form, 'Save')
    await waitFor(() => expect(writes(api, 'PATCH', idOf('10 km'))).toHaveLength(2))
    expect(writes(api, 'PATCH', idOf('10 km'))[1]!.body).toMatchObject({ details: 'Mine', version: 3 })
  })

  it('shows a validation error inline and keeps the dialog open', async () => {
    const { panel } = await openNode('10 km', { treeProblem: { code: 'validation', status: 400 } })
    click(panel, 'Edit')
    const form = await dialog()
    click(form, 'Save')
    expect((await within(form).findByRole('alert')).textContent).toBe('The value is not valid.')
    expect(within(form).getByLabelText('Title').getAttribute('aria-invalid')).toBe('true')
  })

  it('shows the name text when the server rejects a title', async () => {
    const { panel } = await openNode('10 km')
    click(panel, 'Edit')
    const form = await dialog()
    fireEvent.change(within(form).getByLabelText('Title'), { target: { value: 'x'.repeat(21) } })
    click(form, 'Save')
    expect((await within(form).findByRole('alert')).textContent).toBe(en['errors.validation_title'])
  })

  it('answers 409 terminal_node_frozen when the deadline of a closed task changes', async () => {
    const api = await openTree()
    const done = nodeIn(api, '5 km')
    const patch = (deadline?: string) =>
      fetch(
        new Request(`http://localhost/api/v1/nodes/${done.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ title: done.title, deadline, version: done.version }),
        }),
      )
    expect((await patch('2030-01-01')).status).toBe(409)
    expect((await patch()).status).toBe(200)
  })

  it('does not show the deadline field for a finished task', async () => {
    const { panel } = await openNode('5 km')
    click(panel, 'Edit')
    const form = await dialog()
    expect(within(form).queryByLabelText('Deadline')).toBeNull()
  })

  it('edits the title of a group', async () => {
    const api = await openTree({}, `/?group=${idOf('Running')}`)
    click(await panelOf('Running'), 'Edit')
    const form = await dialog()
    fireEvent.change(within(form).getByLabelText('Title'), { target: { value: 'Runs' } })
    click(form, 'Save')
    await waitFor(() => expect(writes(api, 'PATCH', idOf('Running'))).toHaveLength(1))
    expect(writes(api, 'PATCH', idOf('Running'))[0]!.body).toEqual({ title: 'Runs', version: 0 })
  })

  it('creates a task in a group; a repeated submit carries the same id', async () => {
    const api = await openTree({ treeProblem: { code: 'validation', status: 400 } }, `/?group=${idOf('Running')}`)
    click(await panelOf('Running'), 'Add task')
    const form = await dialog('New task in Running')
    fireEvent.change(within(form).getByLabelText('Title'), { target: { value: 'Marathon' } })
    click(form, 'Create')
    await within(form).findByRole('alert')
    api.treeProblem = undefined
    click(form, 'Create')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    const [first, second] = writes(api, 'POST', '/nodes').map((c) => c.body as { id: string })
    expect(first!.id).toMatch(/^[0-9a-f-]{36}$/)
    expect(second!.id).toBe(first!.id)
    expect(second).toMatchObject({ parentId: idOf('Running'), title: 'Marathon' })
    expect(second).not.toHaveProperty('predecessorIds')
    expect(status()).toBe('Marathon created')
    expect(nodeIn(api, 'Marathon')).toBeTruthy()
  })

  it('creates a task that comes after chosen tasks', async () => {
    const api = await openTree({}, `/?group=${idOf('Running')}`)
    click(await panelOf('Running'), 'Add task')
    const form = await dialog()
    fireEvent.change(within(form).getByLabelText('Title'), { target: { value: 'Half' } })
    click(form, 'Add predecessor')
    const picker = await dialog('Comes after')
    expect(within(picker).queryByRole('button', { name: /^Diction/ })).toBeTruthy()
    click(picker, /^10 km/)
    expect(within(form).getByText('10 km')).toBeTruthy()
    click(form, 'Create')
    await waitFor(() => expect(writes(api, 'POST', '/nodes')).toHaveLength(1))
    expect(writes(api, 'POST', '/nodes')[0]!.body).toMatchObject({ predecessorIds: [idOf('10 km')] })
  })

  it('creates a subgroup without a colour', async () => {
    const api = await openTree({}, `/?group=${idOf('Running')}`)
    click(await panelOf('Running'), 'Add subgroup')
    const form = await dialog()
    fireEvent.change(within(form).getByLabelText('Title'), { target: { value: 'Trail' } })
    click(form, 'Create')
    await waitFor(() => expect(writes(api, 'POST', '/groups')).toHaveLength(1))
    const body = writes(api, 'POST', '/groups')[0]!.body
    expect(body).toMatchObject({ parentId: idOf('Running'), title: 'Trail' })
    expect(body).not.toHaveProperty('color')
  })

  it('returns focus to the opener and closes with Escape', async () => {
    const { panel } = await openNode('10 km')
    const edit = within(panel).getByRole('button', { name: 'Edit' })
    edit.focus()
    fireEvent.click(edit)
    const form = await dialog()
    fireEvent.keyDown(within(form).getByLabelText('Title'), { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(document.activeElement).toBe(edit)
    expect(window.location.search).toBe(`?node=${idOf('10 km')}`)
  })
})

describe('status transitions', () => {
  it('disables Start with the unfinished predecessors named as links', async () => {
    const { panel } = await openNode('B1')
    expect((within(panel).getByRole('button', { name: 'Start' }) as HTMLButtonElement).disabled).toBe(true)
    const waiting = within(panel).getByText(/Waiting for:/)
    fireEvent.click(within(waiting).getByRole('button', { name: '10 km' }))
    expect(window.location.search).toBe(`?node=${idOf('10 km')}`)
  })

  it('starts a node with today as the default date', async () => {
    const { api, panel } = await openNode('Diction')
    click(panel, 'Start')
    const form = await dialog('Start Diction')
    const date = within(form).getByLabelText('Date') as HTMLInputElement
    expect(date.max).toBe(date.value)
    expect(date.min).toBe('')
    click(form, 'Save')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(writes(api, 'POST', '/transitions')[0]!.body).toEqual({ to: 'active', date: date.value })
    expect(status()).toBe('Diction started')
    expect(await within(await panelOf('Diction')).findByText('Active')).toBeTruthy()
  })

  it('completes with a past date no earlier than the start date and then offers no status action', async () => {
    const { api, panel } = await openNode('10 km')
    click(panel, 'Done')
    const form = await dialog('Complete 10 km')
    const date = within(form).getByLabelText('Date') as HTMLInputElement
    expect(date.min).toBe('2026-03-13')
    fireEvent.change(date, { target: { value: '2026-04-01' } })
    click(form, 'Save')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(writes(api, 'POST', '/transitions')[0]!.body).toEqual({ to: 'done', date: '2026-04-01' })
    expect(status()).toBe('10 km completed')
    const after = await panelOf('10 km')
    await within(after).findByText(/Reopen it to correct them/)
    for (const name of ['Start', 'Done', 'Archive']) expect(within(after).queryByRole('button', { name })).toBeNull()
  })

  it('omits the date when it is cleared', async () => {
    const { api, panel } = await openNode('10 km')
    click(panel, 'Archive')
    const form = await dialog('Archive 10 km')
    fireEvent.change(within(form).getByLabelText('Date'), { target: { value: '' } })
    click(form, 'Save')
    await waitFor(() => expect(writes(api, 'POST', '/transitions')).toHaveLength(1))
    expect(writes(api, 'POST', '/transitions')[0]!.body).toEqual({ to: 'archived' })
  })

  it('offers no status action on a closed node', async () => {
    const { panel } = await openNode('5 km')
    for (const name of ['Start', 'Done', 'Archive']) expect(within(panel).queryByRole('button', { name })).toBeNull()
    expect(within(panel).getByText('Cannot reopen, already started: 10 km')).toBeTruthy()
  })

  it('keeps the dialog open with the translated message when the date is refused', async () => {
    const { api, panel } = await openNode('10 km')
    click(panel, 'Done')
    const form = await dialog()
    // the server refuses a closing date before the start (2026-03-13)
    fireEvent.change(within(form).getByLabelText('Date'), { target: { value: '2026-03-01' } })
    fireEvent.submit(form.querySelector('form')!) // past the browser's own min check
    expect((await within(form).findByRole('alert')).textContent).toBe('This date is not valid for the node.')
    expect(nodeIn(api, '10 km').status).toBe('active')
  })

  it('translates a refused transition', async () => {
    const { panel } = await openNode('10 km', {
      treeProblem: { code: 'invalid_transition' },
      settings: { locale: 'ru' },
    })
    click(panel, ru['tree.action.done'])
    const form = await dialog()
    click(form, ru['tree.save'])
    expect((await within(form).findByRole('alert')).textContent).toBe(ru['errors.invalid_transition'])
  })
})

describe('archive blocked by successors', () => {
  const blocked = (ids?: string[]) => ({ code: 'has_successors', ...(ids && { itemIds: ids }) })
  // archiving 10 km is refused by the stand-in server itself: B1 depends on it

  async function archive(options: Parameters<typeof openTree>[0]) {
    const opened = await openNode('10 km', options)
    click(opened.panel, 'Archive')
    click(await dialog('Archive 10 km'), 'Save')
    return { ...opened, blocked: await dialog('Archiving would leave tasks without a predecessor') }
  }

  it('changes nothing and lists the successors from the problem with Delete and Rewire', async () => {
    const { api, blocked: box } = await archive({ treeProblem: blocked([idOf('B1')]) })
    expect(within(box).getByText('B1')).toBeTruthy()
    expect(within(box).getByRole('button', { name: 'Delete B1…' })).toBeTruthy()
    expect(within(box).getByRole('button', { name: 'Rewire B1…' })).toBeTruthy()
    expect(nodeIn(api, '10 km').status).toBe('active')
    expect(api.tree.edges.some((e) => e.predecessorId === idOf('10 km'))).toBe(true)
  })

  it('falls back to the successors of the cached tree', async () => {
    const { blocked: box } = await archive({ treeProblem: blocked() })
    expect(within(box).getByText('B1')).toBeTruthy()
  })

  it('deletes a successor after a confirmation and lets the archive be retried', async () => {
    const { api, blocked: box } = await archive({ treeProblem: blocked([idOf('B1')]) })
    click(box, 'Delete B1…')
    const confirm = await dialog('Delete B1?')
    expect(within(confirm).getByText('This cannot be undone.')).toBeTruthy()
    api.treeProblem = undefined
    click(confirm, 'Delete')
    await within(box).findByText('Nothing blocks archiving now. Close this and archive again.')
    expect(writes(api, 'POST', 'items:delete')[0]!.body).toEqual({ ids: [idOf('B1')], recursive: false })
    expect(status()).toBe('B1 deleted')
    click(box, 'Done')
    click(await panelOf('10 km'), 'Archive')
    click(await dialog('Archive 10 km'), 'Save')
    await waitFor(() => expect(nodeIn(api, '10 km').status).toBe('archived'))
  })

  it('sends recursive when the successor has dependents', async () => {
    const tree = sampleTree()
    const b1 = tree.items.find((i) => i.title === 'B1')!
    const diction = tree.items.find((i) => i.title === 'Diction')!
    tree.edges.push({ predecessorId: b1.id, successorId: diction.id })
    const { api, blocked: box } = await archive({ tree, treeProblem: blocked([b1.id]) })
    click(box, 'Delete B1…')
    const confirm = await dialog('Delete B1?')
    expect(within(confirm).getByText('and 1 more that depend on or are inside them:')).toBeTruthy()
    fireEvent.click(within(confirm).getByRole('checkbox', { name: 'Also delete these items (1)' }))
    click(confirm, 'Delete')
    await waitFor(() => expect(writes(api, 'POST', 'items:delete')).toHaveLength(1))
    expect(writes(api, 'POST', 'items:delete')[0]!.body).toEqual({ ids: [b1.id], recursive: true })
  })

  it('opens the successor on the edge from this node to rewire it', async () => {
    const { blocked: box } = await archive({ treeProblem: blocked([idOf('B1')]) })
    click(box, 'Rewire B1…')
    const panel = await panelOf('B1')
    expect(within(panel).getByText('Add another dependency, then remove the one on 10 km.')).toBeTruthy()
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

describe('dependencies', () => {
  const withSecondEdge = () => {
    const tree = sampleTree()
    tree.edges.push({ predecessorId: idOf('Diction'), successorId: idOf('B1') })
    return tree
  }

  it('does not disable Remove in advance: not for the last incoming edge, not between two finished tasks', async () => {
    const { panel } = await openNode('B1')
    const last = within(panel).getByRole('button', { name: 'Remove dependency on 10 km' }) as HTMLButtonElement
    expect(last.disabled).toBe(false)
    expect(within(panel).queryByText('Add another dependency first')).toBeNull()
  })

  it('removes an edge between two finished tasks: the server answer decides', async () => {
    const tree = sampleTree()
    for (const title of ['5 km', '10 km'])
      Object.assign(
        tree.items.find((i) => i.title === title)!,
        { status: 'done' },
      )
    const { api, panel } = await openNode('5 km', { tree })
    const remove = within(panel).getByRole('button', { name: 'Remove 10 km from dependents' }) as HTMLButtonElement
    expect(remove.disabled).toBe(false)
    expect(within(panel).queryByText('Both are finished: this link is history')).toBeNull()
    click(panel, 'Remove 10 km from dependents')
    await waitFor(() => expect(status()).toBe('Dependency removed'))
    expect(api.tree.edges.some((e) => e.predecessorId === idOf('5 km') && e.successorId === idOf('10 km'))).toBe(false)
  })

  it('removes an edge when the successor has another way in', async () => {
    const { api, panel } = await openNode('B1', { tree: withSecondEdge() })
    click(panel, 'Remove dependency on 10 km')
    await waitFor(() => expect(status()).toBe('Dependency removed'))
    expect(
      api.calls.some((c) => c.method === 'DELETE' && c.path.endsWith(`/edges/${idOf('10 km')}/${idOf('B1')}`)),
    ).toBe(true)
    await waitFor(() =>
      expect(within(screen.getByRole('complementary')).queryByRole('button', { name: /^10 km/ })).toBeNull(),
    )
  })

  it('shows a refused removal translated next to the lists', async () => {
    const { panel } = await openNode('B1', { tree: withSecondEdge(), treeProblem: { code: 'last_incoming_edge' } })
    click(panel, 'Remove dependency on 10 km')
    expect((await within(panel).findByRole('alert')).textContent).toBe(
      'Add another dependency first: this is the only one.',
    )
  })

  it('adds a dependency from a filtered picker grouped by branch, without impossible choices', async () => {
    const tree = sampleTree()
    Object.assign(
      tree.items.find((i) => i.title === '5 km')!,
      { status: 'archived', archivedOn: '2026-04-01' },
    )
    const { api, panel } = await openNode('Diction', { tree })
    click(panel, 'Add dependency')
    const picker = await dialog('Add dependency to Diction')
    expect(within(picker).getByRole('heading', { name: 'Sport' })).toBeTruthy()
    expect(within(picker).getByRole('heading', { name: 'Soft skills' })).toBeTruthy()
    const names = within(picker)
      .getAllByRole('button')
      .map((b) => b.textContent ?? '')
    expect(names.filter((n) => n.startsWith('10 km') || n.startsWith('B1'))).toHaveLength(2)
    expect(names.some((n) => n.startsWith('Diction') || n.startsWith('5 km'))).toBe(false)
    fireEvent.change(within(picker).getByLabelText('Filter tasks'), { target: { value: 'b1' } })
    expect(within(picker).queryByRole('heading', { name: 'Sport' })).toBeNull()
    click(picker, /^B1/)
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(writes(api, 'POST', '/edges')[0]!.body).toEqual({ predecessorId: idOf('B1'), successorId: idOf('Diction') })
    expect(status()).toBe('Dependency added')
    const after = await panelOf('Diction')
    await waitFor(() =>
      expect(
        within(within(after).getByText('Depends on').parentElement!).getByRole('button', { name: /^B1/ }),
      ).toBeTruthy(),
    )
  })

  it('keeps the picker open and shows the cycle refusal translated', async () => {
    const { panel } = await openNode('5 km', { settings: { locale: 'ru' } })
    click(panel, ru['tree.edge.add'])
    const picker = await dialog()
    // 5 km -> 10 km -> B1 already exists: B1 -> 5 km would close a cycle
    click(picker, /^B1/)
    expect((await within(picker).findByRole('alert')).textContent).toBe(ru['errors.would_create_cycle'])
    expect(screen.getByRole('dialog')).toBeTruthy()
  })
})

const closeAs = (tree: ReturnType<typeof sampleTree>, title: string, patch: object) =>
  Object.assign(
    tree.items.find((i) => i.title === title)!,
    patch,
  )
const mapItem = (name: RegExp | string) =>
  within(screen.getByRole('group', { name: 'Skill tree map' })).getByRole('button', { name })

describe('reopen and the frozen dates of a closed task', () => {
  it('reopens a done task: no date is sent, it is active again with its start date and is announced', async () => {
    const tree = sampleTree()
    closeAs(tree, '10 km', { status: 'done', completedOn: '2026-04-01' })
    const { api, panel } = await openNode('10 km', { tree })
    click(panel, 'Reopen')
    await waitFor(() => expect(status()).toBe('10 km reopened'))
    expect(writes(api, 'POST', '/transitions')[0]!.body).toEqual({ to: 'active' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(nodeIn(api, '10 km')).toMatchObject({ status: 'active', startedOn: '2026-03-13', completedOn: null })
    const after = await panelOf('10 km')
    expect(await within(after).findByRole('button', { name: 'Done' })).toBeTruthy()
    expect(within(after).queryByRole('button', { name: 'Reopen' })).toBeNull()
  })

  it('reopens an archived task', async () => {
    const tree = sampleTree()
    closeAs(tree, 'Diction', { status: 'archived', startedOn: '2026-04-01', archivedOn: '2026-04-02' })
    const { api, panel } = await openNode('Diction', { tree })
    click(panel, 'Reopen')
    await waitFor(() => expect(nodeIn(api, 'Diction').status).toBe('active'))
    expect(nodeIn(api, 'Diction').archivedOn).toBeNull()
    expect(status()).toBe('Diction reopened')
  })

  it('disables Reopen with the started successors named as a visible hint', async () => {
    // 5 km is done and 10 km, its successor, is active
    const { api, panel } = await openNode('5 km')
    const reopen = within(panel).getByRole('button', { name: 'Reopen' }) as HTMLButtonElement
    expect(reopen.disabled).toBe(true)
    const hint = within(panel).getByText('Cannot reopen, already started: 10 km')
    expect(reopen.getAttribute('aria-describedby')).toBe(hint.id)
    expect(writes(api, 'POST', '/transitions')).toHaveLength(0)
  })

  it('shows the translated refusal with the blocking tasks when the server knows better', async () => {
    const tree = sampleTree()
    closeAs(tree, '10 km', { status: 'done', completedOn: '2026-04-01' })
    const { api, panel } = await openNode('10 km', { tree: structuredClone(tree), settings: { locale: 'ru' } })
    nodeIn(api, 'B1').status = 'active'
    click(panel, ru['tree.action.reopen'])
    const form = await dialog()
    expect(within(form).getByRole('alert').textContent).toBe(ru['errors.reopen_blocked_by_successors'])
    expect(within(form).getByText('B1')).toBeTruthy()
    expect(nodeIn(api, '10 km').status).toBe('done')
  })

  it('reopens from the context menu and disables it there with the reason', async () => {
    const tree = sampleTree()
    closeAs(tree, '10 km', { status: 'done', completedOn: '2026-04-01' })
    const { api } = await openNode('10 km', { tree })
    fireEvent.contextMenu(mapItem(/^5 km\./))
    const blocked = await screen.findByRole('menu', { name: 'Actions for 5 km' })
    // 10 km (its successor) is done, not not_started
    const row = within(blocked).getByRole('menuitem', { name: 'Reopen' }) as HTMLButtonElement
    expect(row.disabled).toBe(true)
    expect(row.title).toBe('Cannot reopen, already started: 10 km')
    fireEvent.keyDown(blocked, { key: 'Escape' })
    fireEvent.contextMenu(mapItem(/^10 km\./))
    const menu = await screen.findByRole('menu', { name: 'Actions for 10 km' })
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Reopen' }))
    await waitFor(() => expect(nodeIn(api, '10 km').status).toBe('active'))
    expect(status()).toBe('10 km reopened')
  })

  it('shows the dates of a closed task read-only', async () => {
    const { panel } = await openNode('5 km')
    expect(within(panel).getByText('Mar 12')).toBeTruthy()
    expect(within(panel).queryByRole('button', { name: /^Edit date/ })).toBeNull()
    expect(within(panel).getByText(/Reopen it to correct them/)).toBeTruthy()
  })

  it('sends only title, details and the stored deadline when editing a closed task, and shows the frozen code translated', async () => {
    const tree = sampleTree()
    closeAs(tree, '10 km', { status: 'done', completedOn: '2026-04-01' })
    const { api, panel } = await openNode('10 km', { tree })
    click(panel, 'Edit')
    const form = await dialog()
    expect(within(form).queryByLabelText('Deadline')).toBeNull()
    fireEvent.change(within(form).getByLabelText('Notes'), { target: { value: 'Felt good' } })
    click(form, 'Save')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    const body = writes(api, 'PATCH', idOf('10 km'))[0]!.body as Record<string, unknown>
    expect(Object.keys(body).filter((k) => k.endsWith('On'))).toEqual([])
    expect(body).toMatchObject({ details: 'Felt good', deadline: '2026-06-05' })
  })

  it('translates terminal_node_frozen in the edit dialog', async () => {
    const tree = sampleTree()
    closeAs(tree, '10 km', { status: 'done', completedOn: '2026-04-01' })
    const { panel } = await openNode('10 km', { tree, treeProblem: { code: 'terminal_node_frozen' } })
    click(panel, 'Edit')
    const form = await dialog()
    click(form, 'Save')
    expect((await within(form).findByRole('alert')).textContent).toBe(en['errors.terminal_node_frozen'])
  })
})

describe('realistic server refusals', () => {
  it('refuses to start a task whose predecessor is not done and says so', async () => {
    // the cached tree shows 10 km done, the server knows better
    const tree = sampleTree()
    tree.items.find((i) => i.title === '10 km')!.status = 'done'
    const { api, panel } = await openNode('B1', { tree: structuredClone(tree) })
    nodeIn(api, '10 km').status = 'active'
    click(panel, 'Start')
    const form = await dialog()
    click(form, 'Save')
    expect((await within(form).findByRole('alert')).textContent).toBe(en['errors.predecessors_not_done'])
    expect(nodeIn(api, 'B1').status).toBe('not_started')
  })

  it('offers a blocked archive of a task with successors from the real rule', async () => {
    const { api, panel } = await openNode('10 km')
    click(panel, 'Archive')
    click(await dialog('Archive 10 km'), 'Save')
    const box = await dialog('Archiving would leave tasks without a predecessor')
    expect(within(box).getByText('B1')).toBeTruthy()
    expect(nodeIn(api, '10 km').status).toBe('active')
  })

  it('clears the rewire hint when the selection moves away and back', async () => {
    const { panel } = await openNode('10 km')
    click(panel, 'Archive')
    click(await dialog('Archive 10 km'), 'Save')
    click(await dialog('Archiving would leave tasks without a predecessor'), 'Rewire B1…')
    const hint = 'Add another dependency, then remove the one on 10 km.'
    expect(within(await panelOf('B1')).getByText(hint)).toBeTruthy()
    // away and back: the hint is gone
    fireEvent.click(within(await panelOf('B1')).getAllByRole('button', { name: /^10 km/ })[0]!)
    fireEvent.click(within(await panelOf('10 km')).getAllByRole('button', { name: /^B1/ })[0]!)
    expect(within(await panelOf('B1')).queryByText(hint)).toBeNull()
  })

  it('clears the rewire hint once the new dependency is added', async () => {
    const { api } = await openNode('10 km')
    click(await panelOf('10 km'), 'Archive')
    click(await dialog('Archive 10 km'), 'Save')
    click(await dialog('Archiving would leave tasks without a predecessor'), 'Rewire B1…')
    const b1 = await panelOf('B1')
    expect(within(b1).getAllByText(/Add another dependency/).length).toBeGreaterThan(0)
    click(b1, 'Add dependency')
    click(await dialog(), /^Diction/)
    await waitFor(() =>
      expect(api.tree.edges.some((e) => e.successorId === idOf('B1') && e.predecessorId === idOf('Diction'))).toBe(
        true,
      ),
    )
    await waitFor(() =>
      expect(within(screen.getByRole('complementary')).queryAllByText(/Add another dependency/)).toHaveLength(0),
    )
  })
})

describe('modal dialogs', () => {
  it('make the rest of the page inert while open, also on a wide screen, and restore it on close', async () => {
    const { panel } = await openNode('10 km')
    const page = screen.getByRole('heading', { name: 'Skill Tree' }).closest('#root, body > div')!
    click(panel, 'Edit')
    const form = await dialog('Edit 10 km')
    expect(page.hasAttribute('inert')).toBe(true)
    expect(form.closest('[inert]')).toBeNull()
    click(form, 'Cancel')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(page.hasAttribute('inert')).toBe(false)
  })

  it('keeps the first dialog inert under a nested one and frees it afterwards', async () => {
    const { panel } = await openNode('10 km')
    click(panel, 'Archive')
    click(await dialog('Archive 10 km'), 'Save')
    const blocked = await dialog('Archiving would leave tasks without a predecessor')
    click(blocked, 'Delete B1…')
    const confirm = await dialog('Delete B1?')
    expect(blocked.closest('[inert]')).not.toBeNull()
    click(confirm, 'Cancel')
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Delete B1?' })).toBeNull())
    expect(blocked.closest('[inert]')).toBeNull()
  })
})
