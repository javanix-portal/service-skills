import { vi } from 'vitest'
import type { components } from '../api/schema'

type Me = components['schemas']['Me']
type UserSettings = components['schemas']['UserSettings']
type Tree = components['schemas']['Tree']
type TreeItem = components['schemas']['TreeItem']

export interface Call {
  method: string
  path: string
  body: unknown
  headers: Headers
}

export interface MockOptions {
  me?: Me | null
  settings?: Partial<UserSettings>
  info?: { version: string; commit: string }
  /** `GET /portal`: the apps.json URL (null, the default: no switcher). */
  appsUrl?: string | null
  /** The `portal` object of the `apps.json` served at `appsUrl`; unset: that fetch fails (404). */
  portal?: { privacyUrl?: string; termsUrl?: string }
  settingsStatus?: number
  logoutRedirect?: string
  /** `POST /account/delete` answers `{redirect}` with this value (default null). */
  deleteRedirect?: string | null
  /** `POST /account/delete` answers 502 idp_unreachable (nothing deleted); clear it to let a retry succeed. */
  deleteFails?: boolean
  /** `POST /auth/logout` answers 403 csrf, or the connection fails; clear it to let a retry succeed. */
  logoutFails?: 'csrf' | 'network'
  exportStatus?: number
  tree?: Tree
  /** `GET /tree` fails with this status. */
  treeStatus?: number
  /** Every tree mutation answers with this problem (409 and a code unless given) instead of succeeding. */
  treeProblem?: { code: string; status?: number } & Record<string, unknown>
}

export interface MockApi {
  calls: Call[]
  me: Me | null
  settings: UserSettings
  count: (method: string, path: string) => number
  patches: () => unknown[]
  tree: Tree
  /** The problem every tree mutation answers with; set to undefined to let writes succeed again. */
  treeProblem: MockOptions['treeProblem']
}

const TREE_WRITES = [/\/(groups|nodes|edges)(\/|$)/, /items:delete$/]

const problem = (status: number, code: string, extra: object = {}) =>
  new Response(JSON.stringify({ ...extra, title: code, status, code }), {
    status,
    headers: { 'Content-Type': 'application/problem+json' },
  })

/** The API validation: a name has 1 to 20 UTF-16 units. */
const badTitle = (title: string | undefined) => title !== undefined && (title.trim().length < 1 || title.length > 20)
const badTitleProblem = () => problem(400, 'validation', { errors: [{ field: 'title', message: 'size' }] })

const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } })

let nextId = 0
const uuid = () => `00000000-0000-4000-8000-${String(++nextId).padStart(12, '0')}`

function item(parentId: string | null, kind: 'group' | 'node', title: string, extra: Partial<TreeItem> = {}): TreeItem {
  return {
    id: uuid(),
    kind,
    parentId,
    title,
    color: null,
    effectiveColor: null,
    createdAt: `2026-01-01T00:00:${String(nextId).padStart(2, '0')}Z`,
    version: 0,
    status: kind === 'node' ? 'not_started' : null,
    deadline: null,
    startedOn: null,
    completedOn: null,
    archivedOn: null,
    details: null,
    ...extra,
  }
}

/** Two branches: Sport (teal; Running: 5 km done, 10 km active) and Soft skills (blue; Languages > English: B1; Diction directly under the branch). 10 km -> B1 crosses the branches. */
export function sampleTree(): Tree {
  nextId = 0
  const root = item(null, 'group', 'Root')
  const sport = item(root.id, 'group', 'Sport', { color: 'teal', effectiveColor: 'teal' })
  const running = item(sport.id, 'group', 'Running', { effectiveColor: 'teal' })
  const km5 = item(running.id, 'node', '5 km', {
    effectiveColor: 'teal',
    status: 'done',
    startedOn: '2026-02-01',
    completedOn: '2026-03-12',
  })
  const km10 = item(running.id, 'node', '10 km', {
    effectiveColor: 'teal',
    status: 'active',
    startedOn: '2026-03-13',
    deadline: '2026-06-05',
  })
  const soft = item(root.id, 'group', 'Soft skills', { color: 'blue', effectiveColor: 'blue' })
  const languages = item(soft.id, 'group', 'Languages', { effectiveColor: 'blue' })
  const english = item(languages.id, 'group', 'English', { effectiveColor: 'blue' })
  const b1 = item(english.id, 'node', 'B1', { effectiveColor: 'blue' })
  const diction = item(soft.id, 'node', 'Diction', { effectiveColor: 'blue' })
  const edge = (a: TreeItem, b: TreeItem) => ({ predecessorId: a.id, successorId: b.id })
  return {
    items: [root, sport, running, km5, km10, soft, languages, english, b1, diction],
    edges: [edge(running, km5), edge(km5, km10), edge(km10, b1), edge(soft, diction)],
  }
}

interface NodeBody extends Partial<TreeItem> {
  to?: 'active' | 'done' | 'archived'
  date?: string
  predecessorIds?: string[]
  parentId?: string
  ids?: string[]
  color?: string
  recursive?: boolean
}

const CLOSING_DATE = { active: 'startedOn', done: 'completedOn', archived: 'archivedOn' } as const

const todayUtc = () => new Date().toISOString().slice(0, 10)

/** The date rules of the server: not in the future (the mock user's zone is UTC), a closing date not before the start. */
function badDate(node: TreeItem, date: string | undefined, field: keyof typeof CLOSING_DATE | undefined) {
  if (!date) return false
  if (date > todayUtc()) return true
  return field !== 'active' && node.startedOn !== null && date < node.startedOn
}

/** Whether `to` is reachable from `from` over node-to-node edges. */
function reaches(tree: Tree, from: string, to: string): boolean {
  const seen = new Set<string>()
  const queue = [from]
  for (const id of queue) {
    if (id === to) return true
    if (seen.has(id)) continue
    seen.add(id)
    for (const e of tree.edges) if (e.predecessorId === id) queue.push(e.successorId)
  }
  return false
}

/** The effect of a tree write on the stand-in server's tree, with the answer the real server would give. */
function applyWrite(tree: Tree, method: string, path: string, raw: unknown): Response {
  const body = (raw ?? {}) as NodeBody
  const find = (id: string | undefined) => tree.items.find((i) => i.id === id)
  const edges = path.match(/\/edges\/([^/]+)\/([^/]+)$/)
  if (edges) {
    tree.edges = tree.edges.filter((e) => !(e.predecessorId === edges[1] && e.successorId === edges[2]))
    return new Response(null, { status: 204 })
  }
  if (path.endsWith('/edges')) {
    const edge = body as unknown as Tree['edges'][number]
    if (reaches(tree, edge.successorId, edge.predecessorId)) return problem(409, 'would_create_cycle')
    tree.edges.push(edge)
    return new Response(null, { status: 201 })
  }
  if (path.endsWith('items:delete')) {
    // the server needs `recursive` whenever a chosen node has a successor or a chosen group has a child, even when
    // those are chosen too; it then removes group contents and, for tasks, all transitive successors
    const needing = (body.ids ?? []).filter((id) =>
      find(id)?.kind === 'group'
        ? tree.items.some((i) => i.parentId === id)
        : tree.edges.some((e) => e.predecessorId === id),
    )
    if (!body.recursive && needing.length > 0) return problem(409, 'recursive_required', { itemIds: needing })
    const gone = new Set(body.ids)
    for (const id of gone) {
      const kids = find(id)?.kind === 'group' ? tree.items.filter((i) => i.parentId === id).map((i) => i.id) : []
      const next = tree.edges
        .filter((e) => e.predecessorId === id && find(id)?.kind === 'node')
        .map((e) => e.successorId)
      for (const other of [...kids, ...next]) gone.add(other)
    }
    tree.items = tree.items.filter((i) => !gone.has(i.id))
    tree.edges = tree.edges.filter((e) => !gone.has(e.predecessorId) && !gone.has(e.successorId))
    return new Response(null, { status: 204 })
  }
  const transition = path.match(/\/nodes\/([^/]+)\/transitions$/)
  if (transition) {
    const node = find(transition[1])!
    const terminal = node.status === 'done' || node.status === 'archived'
    if (terminal) {
      // the only way out of a terminal status is Reopen, with no date, while no successor was started
      if (body.to !== 'active') return problem(409, 'invalid_transition')
      if (body.date) return problem(400, 'validation')
      const started = tree.edges
        .filter((e) => e.predecessorId === node.id)
        .map((e) => e.successorId)
        .filter((id) => find(id)?.status !== 'not_started')
      if (started.length > 0) return problem(409, 'reopen_blocked_by_successors', { itemIds: started })
      node.status = 'active'
      node.completedOn = null
      node.archivedOn = null
      node.version += 1
      return json(node)
    }
    const undone = tree.edges
      .filter((e) => e.successorId === node.id && find(e.predecessorId)?.kind === 'node')
      .map((e) => e.predecessorId)
      .filter((id) => find(id)?.status !== 'done')
    if (body.to === 'active' && undone.length > 0) return problem(409, 'predecessors_not_done', { itemIds: undone })
    const successors = tree.edges.filter((e) => e.predecessorId === node.id).map((e) => e.successorId)
    if (body.to === 'archived' && successors.length > 0) return problem(409, 'has_successors', { itemIds: successors })
    if (badDate(node, body.date, body.to)) return problem(409, 'invalid_date')
    node.status = body.to!
    node[CLOSING_DATE[body.to!]] = body.date ?? '2026-11-22'
    node.version += 1
    return json(node)
  }
  if (badTitle(body.title)) return badTitleProblem()
  const patched = find(path.split('/').pop())
  if (method === 'PATCH' && patched && body.version !== undefined && body.version !== patched.version)
    return problem(409, 'version_conflict')
  if (method === 'PATCH' && patched?.kind === 'group') {
    // partial: only what is sent changes; a branch colour is inherited by everything below
    if (body.title !== undefined) patched.title = body.title
    if (body.color) {
      patched.color = body.color
      const recolour = (parentId: string) =>
        tree.items
          .filter((i) => i.parentId === parentId)
          .forEach((i) => {
            i.effectiveColor = body.color!
            recolour(i.id)
          })
      patched.effectiveColor = body.color
      recolour(patched.id)
    }
    patched.version += 1
    return json(patched)
  }
  if (method === 'PATCH' && patched) {
    // a closed node's deadline and dates are frozen (an absent deadline clears it, an absent date is unchanged)
    if (
      (patched.status === 'done' || patched.status === 'archived') &&
      ((body.deadline ?? null) !== patched.deadline ||
        (['startedOn', 'completedOn', 'archivedOn'] as const).some((f) => body[f] && body[f] !== patched[f]))
    )
      return problem(409, 'terminal_node_frozen')
    // a date that does not apply to the node's status, a future date or a closing date before the start
    const applies = {
      startedOn: patched.status !== 'not_started',
      completedOn: patched.status === 'done',
      archivedOn: patched.status === 'archived',
    }
    for (const field of Object.keys(applies) as (keyof typeof applies)[])
      if (body[field] && (!applies[field] || badDate(patched, body[field], field === 'startedOn' ? 'active' : 'done')))
        return problem(409, 'invalid_date')
    Object.assign(patched, {
      title: body.title,
      deadline: body.deadline ?? null,
      details: body.details ?? null,
      version: patched.version + 1,
    })
    for (const field of ['startedOn', 'completedOn', 'archivedOn'] as const)
      if (body[field]) patched[field] = body[field]
    return json(patched)
  }
  const parent = find(body.parentId)!
  const created = item(parent.id, path.endsWith('/nodes') ? 'node' : 'group', body.title!, {
    id: (body as { id: string }).id,
    color: body.color ?? null,
    effectiveColor: body.color ?? parent.effectiveColor,
  })
  tree.items.push(created)
  const from = body.predecessorIds?.length ? body.predecessorIds : [parent.id]
  if (created.kind === 'node')
    for (const predecessorId of from) tree.edges.push({ predecessorId, successorId: created.id })
  return json(created)
}

export const ADA: Me = { id: '11111111-1111-4111-8111-111111111111', displayName: 'Ada Lovelace', avatarUrl: null }

/** A stateful stand-in for the server; replaces global fetch for the test. */
export function mockApi(options: MockOptions = {}): MockApi {
  const state: MockApi = {
    calls: [],
    me: options.me === undefined ? ADA : options.me,
    settings: {
      userId: ADA.id,
      timezone: 'UTC',
      locale: 'en',
      createdAt: '2026-11-22T10:00:00Z',
      updatedAt: '2026-11-22T10:00:00Z',
      ...options.settings,
    },
    count: (method, path) => state.calls.filter((c) => c.method === method && c.path === path).length,
    patches: () => state.calls.filter((c) => c.method === 'PATCH').map((c) => c.body),
    tree: options.tree ?? sampleTree(),
    treeProblem: options.treeProblem,
  }

  vi.stubGlobal('fetch', async (input: Request | string | URL, init?: RequestInit) => {
    const request =
      input instanceof Request
        ? input
        : new Request(typeof input === 'string' ? new URL(input, 'http://localhost') : input, init)
    const path = new URL(request.url).pathname
    // the portal's apps.json (the widgets fetch it with a plain URL); not an API call, so not recorded
    if (path === '/apps.json') {
      if (options.portal === undefined) return new Response(null, { status: 404 })
      return json({
        version: 1,
        apps: [{ id: 'skills', name: 'Skill Tree', url: 'https://skills.example/' }],
        portal: options.portal,
      })
    }
    const text = await request.clone().text()
    const body: unknown = text ? JSON.parse(text) : undefined
    state.calls.push({ method: request.method, path, body, headers: request.headers })
    const route = `${request.method} ${path}`

    switch (route) {
      case 'GET /api/v1/me':
        return state.me ? json(state.me) : problem(401, 'unauthorized')
      case 'GET /api/v1/settings':
        return options.settingsStatus ? problem(options.settingsStatus, 'unknown') : json(state.settings)
      case 'PATCH /api/v1/settings':
        state.settings = { ...state.settings, ...(body as Partial<UserSettings>) }
        return json(state.settings)
      case 'GET /api/v1/info':
        return json(options.info ?? { version: 'dev', commit: 'unknown' })
      case 'GET /api/v1/portal':
        return json({ appsUrl: options.appsUrl ?? null })
      case 'POST /api/v1/auth/logout':
        if (options.logoutFails === 'network') throw new TypeError('Failed to fetch')
        if (options.logoutFails === 'csrf') return problem(403, 'csrf')
        state.me = null
        return json({ redirectUrl: options.logoutRedirect ?? '/' })
      case 'POST /account/delete':
        if (options.deleteFails) return new Response(JSON.stringify({ error: 'idp_unreachable' }), { status: 502 })
        return json({ redirect: options.deleteRedirect ?? null })
      case 'DELETE /api/v1/me':
        state.me = null
        return new Response(null, { status: 204 })
      case 'GET /api/v1/me/export':
        if (options.exportStatus) return problem(options.exportStatus, 'unknown')
        return new Response('{"user":{}}', {
          headers: {
            'Content-Type': 'application/json',
            'Content-Disposition': 'attachment; filename="export-2026-11-22.json"',
          },
        })
      case 'GET /api/v1/tree':
        return options.treeStatus ? problem(options.treeStatus, 'unknown') : json(state.tree)
      default:
        if (path.startsWith('/api/v1/') && request.method !== 'GET' && TREE_WRITES.some((re) => re.test(path))) {
          const failure = state.treeProblem
          if (failure) return problem(failure.status ?? 409, failure.code, failure)
          return applyWrite(state.tree, request.method, path, body)
        }
        return problem(404, 'not_found')
    }
  })
  return state
}

/** The device the app runs on: preferred languages and IANA zone. */
export function setDevice(languages: string[], timeZone: string): void {
  Object.defineProperty(navigator, 'languages', { value: languages, configurable: true })
  Object.defineProperty(navigator, 'language', { value: languages[0], configurable: true })
  const original = Intl.DateTimeFormat.prototype.resolvedOptions
  vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockImplementation(function (this: Intl.DateTimeFormat) {
    return { ...original.call(this), timeZone }
  })
}
