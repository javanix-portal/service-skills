import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ru } from '../../i18n/ru'
import { sampleTree, type MockApi } from '../../test/mockApi'
import { idOf, openTree } from '../../test/openTree'

// jsdom has no pointer capture
beforeEach(() => {
  SVGElement.prototype.setPointerCapture = vi.fn()
})
afterEach(() => vi.useRealTimers())

const writes = (api: MockApi, pathEnd: string) =>
  api.calls.filter((c) => c.method === 'POST' && c.path.endsWith(pathEnd))
const svg = () => document.querySelector('svg[role="group"]')!
const nodeEl = (title: string) => document.querySelector(`[data-item-id="${idOf(title)}"]`)!
const view = () => document.querySelector('[data-zoom]')!.getAttribute('style')

/** Where a node is drawn: the map has no size in jsdom, so the camera is the identity and the screen is the world. */
function at(title: string) {
  const [x, y] = nodeEl(title)
    .getAttribute('transform')!
    .match(/-?[\d.]+/g)!
    .map(Number)
  return { clientX: x!, clientY: y! }
}

const grab = (title: string, touch = false) =>
  fireEvent.pointerDown(nodeEl(title), { pointerId: 1, pointerType: touch ? 'touch' : 'mouse', ...at(title) })
const move = (to: { clientX: number; clientY: number }) => fireEvent.pointerMove(svg(), { pointerId: 1, ...to })
const release = (to: { clientX: number; clientY: number }) => fireEvent.pointerUp(svg(), { pointerId: 1, ...to })
const FAR = { clientX: 4000, clientY: 4000 }
const nearby = (title: string) => ({ clientX: at(title).clientX + 40, clientY: at(title).clientY + 40 })
const arrow = () => document.querySelector('line[marker-end]')

describe('drag from a task', () => {
  it('has no port, and says on a task (not on an archived one) that it can be dragged', async () => {
    const tree = sampleTree()
    Object.assign(
      tree.items.find((i) => i.title === 'Diction')!,
      { status: 'archived', archivedOn: '2026-04-01' },
    )
    await openTree({ tree }, `/?node=${idOf('B1')}`)
    expect(document.querySelector('[data-port-for]')).toBeNull()
    expect(nodeEl('B1').querySelector('title')!.textContent).toContain('Drag to another task to link')

    expect(nodeEl('Diction').querySelector('title')!.textContent).toBe('Diction')
  })

  it('draws the arrow, marks valid targets and creates the edge on a drop on a task, from a task that is not selected', async () => {
    const api = await openTree()
    grab('Diction')
    move(nearby('Diction'))
    expect(arrow()).toBeTruthy()
    // B1 is a valid target; Diction (the source) is not dimmed
    expect(nodeEl('B1').getAttribute('opacity')).toBeNull()
    move(at('B1'))
    release(at('B1'))
    await waitFor(() => expect(writes(api, '/edges')).toHaveLength(1))
    expect(writes(api, '/edges')[0]!.body).toEqual({ predecessorId: idOf('Diction'), successorId: idOf('B1') })
    expect(screen.getByRole('status').textContent).toBe('Dependency added')
    expect(arrow()).toBeNull()
    // the drag did not select anything
    expect(window.location.search).toBe('')
  })

  it('still selects on a plain click', async () => {
    await openTree()
    grab('Diction')
    release(at('Diction'))
    fireEvent.click(nodeEl('Diction'))
    expect(window.location.search).toBe(`?node=${idOf('Diction')}`)
    expect(arrow()).toBeNull()
  })

  it('pans when the drag starts on the background, and does not when it starts on a task', async () => {
    await openTree()
    const before = view()
    fireEvent.pointerDown(svg(), { pointerId: 2, pointerType: 'mouse', clientX: 10, clientY: 10 })
    fireEvent.pointerMove(svg(), { pointerId: 2, clientX: 80, clientY: 60 })
    fireEvent.pointerUp(svg(), { pointerId: 2, clientX: 80, clientY: 60 })
    const panned = view()
    expect(panned).not.toBe(before)
    grab('Diction')
    move(FAR)
    expect(view()).toBe(panned)
    expect(SVGElement.prototype.setPointerCapture).toHaveBeenCalled()
  })

  it('dims a task the link cannot go to', async () => {
    await openTree()
    grab('B1')
    move(nearby('B1'))
    // 5 km -> 10 km -> B1: a link B1 -> 5 km would be a loop
    expect(nodeEl('5 km').getAttribute('opacity')).toBe('0.35')
    expect(nodeEl('Diction').getAttribute('opacity')).toBeNull()
  })

  it('sends nothing and says why when dropped on a task that cannot be linked', async () => {
    const api = await openTree()
    grab('B1')
    move(at('5 km'))
    release(at('5 km'))
    expect((await screen.findByRole('alert')).textContent).toContain('cannot be linked')
    expect(writes(api, '/edges')).toHaveLength(0)
  })

  it('opens the form for a new task, bound to the source, when dropped on empty space', async () => {
    const api = await openTree()
    grab('Diction')
    move(FAR)
    release(FAR)
    expect(await screen.findByRole('dialog', { name: 'New task after Diction' })).toBeTruthy()
    expect(api.calls.filter((c) => c.method === 'POST')).toHaveLength(0)
  })

  it('cannot start from an archived task', async () => {
    const tree = sampleTree()
    Object.assign(
      tree.items.find((i) => i.title === 'Diction')!,
      { status: 'archived', archivedOn: '2026-04-01' },
    )
    const api = await openTree({ tree })
    grab('Diction')
    move(FAR)
    expect(arrow()).toBeNull()
    release(FAR)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(api.calls.filter((c) => c.method === 'POST')).toHaveLength(0)
  })

  it('cancels with Escape, keeps the selection and sends nothing', async () => {
    const api = await openTree({}, `/?node=${idOf('Diction')}`)
    grab('Diction')
    move(at('B1'))
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(arrow()).toBeNull()
    release(at('B1'))
    expect(api.calls.filter((c) => c.method === 'POST')).toHaveLength(0)
    expect(screen.queryByRole('dialog', { name: /New task/ })).toBeNull()
    expect(screen.getByRole('complementary', { name: 'Diction' })).toBeTruthy()
  })

  it('cancels when the pointer is cancelled', async () => {
    const api = await openTree()
    grab('Diction')
    move(at('B1'))
    fireEvent.pointerCancel(svg(), { pointerId: 1 })
    expect(arrow()).toBeNull()
    expect(api.calls.filter((c) => c.method === 'POST')).toHaveLength(0)
  })

  it('shows the translated server refusal and keeps the tree as it was', async () => {
    const api = await openTree({ settings: { locale: 'ru' }, treeProblem: { code: 'edge_violates_invariant' } })
    grab('Diction')
    move(at('B1'))
    release(at('B1'))
    expect((await screen.findByRole('alert')).textContent).toContain(ru['errors.edge_violates_invariant'])
    expect(api.tree.edges.some((e) => e.predecessorId === idOf('Diction') && e.successorId === idOf('B1'))).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: ru['tree.connect.dismiss'] }))
    expect(screen.queryByRole('alert')).toBeNull()
  })
})

describe('drag from a task with a finger', () => {
  const hold = (ms: number) => act(() => void vi.advanceTimersByTime(ms))

  it('arms the link after a press-and-hold, then a drag to a task creates the edge', async () => {
    const api = await openTree()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    grab('Diction', true)
    expect(document.querySelector('[data-armed]')).toBeNull()
    hold(450)
    expect(document.querySelector('[data-armed]')).not.toBeNull()

    move(nearby('Diction'))
    expect(document.querySelector('[data-armed]')).toBeNull()
    expect(arrow()).toBeTruthy()
    move(at('B1'))
    vi.useRealTimers()
    release(at('B1'))
    fireEvent.click(svg())
    await waitFor(() => expect(writes(api, '/edges')).toHaveLength(1))
    expect(writes(api, '/edges')[0]!.body).toEqual({ predecessorId: idOf('Diction'), successorId: idOf('B1') })
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('keeps panning on a quick swipe over a task', async () => {
    await openTree()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const before = view()
    grab('Diction', true)
    hold(100)
    move(nearby('Diction'))
    expect(view()).not.toBe(before)
    expect(arrow()).toBeNull()
    hold(1000)
    expect(document.querySelector('[data-armed]')).toBeNull()
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('opens the menu when the hold goes on without moving', async () => {
    await openTree()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    grab('Diction', true)
    hold(450)
    expect(document.querySelector('[data-armed]')).toBeTruthy()
    hold(300)
    expect(document.querySelector('[data-armed]')).toBeNull()
    expect(screen.getByRole('menu', { name: 'Actions for Diction' })).toBeTruthy()
    // the release and the click that follows do not select again or start a link
    release(at('Diction'))
    expect(arrow()).toBeNull()
  })

  it('opens the menu of a branch at 500ms as before', async () => {
    await openTree()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const pill = document.querySelector(`[data-item-id="${idOf('Sport')}"]`)!
    fireEvent.pointerDown(pill, { pointerId: 3, pointerType: 'touch', clientX: 5, clientY: 5 })
    hold(450)
    expect(screen.queryByRole('menu')).toBeNull()
    hold(100)
    expect(screen.getByRole('menu', { name: 'Actions for Sport' })).toBeTruthy()
    expect(within(screen.getByRole('menu')).getAllByRole('menuitem').length).toBeGreaterThan(0)
  })
})
