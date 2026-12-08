import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { en } from '../../i18n/en'
import { ru } from '../../i18n/ru'
import { sampleTree, type MockApi } from '../../test/mockApi'
import { idOf, openTree } from '../../test/openTree'

const nodePosts = (api: MockApi) => api.calls.filter((c) => c.method === 'POST' && c.path.endsWith('/nodes'))
const dialog = (name: string) => screen.findByRole('dialog', { name })

async function openSuccessor(title: string, options: Parameters<typeof openTree>[0] = {}) {
  const api = await openTree(options, `/?node=${idOf(title)}`)
  const panel = await screen.findByRole('complementary', { name: title })
  fireEvent.click(within(panel).getByRole('button', { name: 'New dependent task' }))
  return { api, form: await dialog(`New task after ${title}`) }
}

const add = (form: HTMLElement, name: string, button = 'Create') => {
  fireEvent.change(within(form).getByLabelText('Title'), { target: { value: name } })
  fireEvent.click(within(form).getByRole('button', { name: button }))
}

describe('create a successor', () => {
  it('creates the task after the source in the same parent with one request and closes', async () => {
    const { api, form } = await openSuccessor('Diction')
    add(form, '2 dan')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(nodePosts(api)).toHaveLength(1)
    expect(nodePosts(api)[0]!.body).toEqual({
      id: expect.any(String) as string,
      parentId: api.tree.items.find((i) => i.title === 'Soft skills')!.id,
      title: '2 dan',
      predecessorIds: [idOf('Diction')],
    })
    expect(screen.getByRole('status').textContent).toBe('2 dan created')
    // as when creating a node elsewhere, the selection stays as it was
    expect(window.location.search).toBe(`?node=${idOf('Diction')}`)
  })

  it('Create and add next keeps the dialog open with the new task as the next source and an empty field', async () => {
    const { api, form } = await openSuccessor('Diction')
    add(form, '2 dan', 'Create and add next')
    const next = await dialog('New task after 2 dan')
    expect(nodePosts(api)).toHaveLength(1)
    expect(screen.getByRole('status').textContent).toBe('2 dan created')
    expect(within(next).getByText('Added: 2 dan')).toBeTruthy()
    expect((within(next).getByLabelText('Title') as HTMLInputElement).value).toBe('')

    add(next, '3 dan', 'Create and add next')
    const last = await dialog('New task after 3 dan')
    const [first, second] = nodePosts(api).map(
      (c) => c.body as { id: string; parentId: string; predecessorIds: string[] },
    )
    expect(second!.predecessorIds).toEqual([first!.id])
    expect(second!.id).not.toBe(first!.id)
    expect(second!.parentId).toBe(first!.parentId)

    add(last, '4 dan')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(nodePosts(api)).toHaveLength(3)
    expect(
      api.tree.items.filter((i) => ['2 dan', '3 dan', '4 dan'].includes(i.title) && i.status === 'not_started'),
    ).toHaveLength(3)
  })

  it('stays on the same source after a refusal and sends the same id again', async () => {
    const { api, form } = await openSuccessor('Diction', { treeProblem: { code: 'edge_violates_invariant' } })
    add(form, '2 dan')
    expect((await within(form).findByRole('alert')).textContent).toBe(en['errors.edge_violates_invariant'])
    expect(screen.getByRole('dialog', { name: 'New task after Diction' })).toBeTruthy()
    expect(within(form).queryByText(/^Added/)).toBeNull()

    api.treeProblem = undefined
    fireEvent.click(within(form).getByRole('button', { name: 'Create' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    const ids = nodePosts(api).map((c) => (c.body as { id: string }).id)
    expect(ids).toHaveLength(2)
    expect(ids[0]).toBe(ids[1])
  })

  it('shows a rejected name and the translated limit', async () => {
    const { api, form } = await openSuccessor('Diction')
    add(form, 'x'.repeat(21))
    expect((await within(form).findByRole('alert')).textContent).toBe(en['errors.validation_title'])
    api.treeProblem = { code: 'limit_reached', status: 422 }
    add(form, 'ok')
    await waitFor(() => expect(within(form).getByRole('alert').textContent).toBe(en['errors.limit_reached']))
  })

  it('is translated', async () => {
    const api = await openTree({ settings: { locale: 'ru' } }, `/?node=${idOf('Diction')}`)
    const panel = await screen.findByRole('complementary', { name: 'Diction' })
    fireEvent.click(within(panel).getByRole('button', { name: ru['tree.edge.addDependent'] }))
    expect(await dialog('Новая задача после «Diction»')).toBeTruthy()
    expect(api.calls.filter((c) => c.method === 'POST')).toHaveLength(0)
  })

  it('opens the create dialog directly: no list of existing tasks, from the panel and from the menu', async () => {
    await openTree({}, `/?node=${idOf('Diction')}`)
    const panel = await screen.findByRole('complementary', { name: 'Diction' })
    fireEvent.click(within(panel).getByRole('button', { name: 'New dependent task' }))
    expect(await dialog('New task after Diction')).toBeTruthy()
    expect(screen.queryByRole('dialog', { name: /Add dependent of/ })).toBeNull()
    expect(screen.queryByRole('searchbox')).toBeNull()
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    fireEvent.contextMenu(document.querySelector(`[data-item-id="${idOf('Diction')}"]`)!)
    fireEvent.click(within(await screen.findByRole('menu')).getByRole('menuitem', { name: 'New dependent task' }))
    expect(await dialog('New task after Diction')).toBeTruthy()
  })

  it('is not offered for an archived task', async () => {
    const tree = sampleTree()
    Object.assign(
      tree.items.find((i) => i.title === 'Diction')!,
      { status: 'archived', archivedOn: '2026-04-01' },
    )
    await openTree({ tree }, `/?node=${idOf('Diction')}`)
    const panel = await screen.findByRole('complementary', { name: 'Diction' })
    expect(within(panel).queryByRole('button', { name: 'New dependent task' })).toBeNull()
  })
})
