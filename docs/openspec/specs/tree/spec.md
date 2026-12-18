# tree specification

Delivered by change `tree-core` (archived, phase 2). The UI is the `tree-ui` capability (changes `tree-ui` and `tree-map`, both archived).

## Requirements

### Requirement: Per-user tree with one root
The system SHALL keep for each user exactly one root group, created together with the user. Groups nest to arbitrary depth below it; a node's parent is a group. Items of one user SHALL be invisible to other users (404).

#### Scenario: New user
- WHEN a user is created
- THEN a root group exists for them and `GET /api/v1/tree` returns it with no edges

#### Scenario: Cross-user access
- WHEN user B requests an item id that belongs to user A
- THEN the response is 404

### Requirement: Item names
The name (`title`) of every item (branch, group, node) SHALL be 1 to 20 characters after trimming, and the system SHALL reject any other length with 400 `validation`, on create and on update. Long text SHALL live in `details`, which only nodes have (up to 10000 characters). Groups and branches SHALL NOT have `details` and SHALL NOT have a description. The root is not named by the user.

#### Scenario: Name at the limit
- WHEN a node is created with a 20-character title
- THEN it is created

#### Scenario: Name over the limit
- WHEN a node, group or branch is created or renamed with a 21-character title
- THEN the response is 400 `validation` and nothing changes

#### Scenario: Empty name
- WHEN a title is empty or only blanks
- THEN the response is 400 `validation`

#### Scenario: Groups have no details
- WHEN a group or branch is created or updated
- THEN the request has no `details` property and the stored group has none

### Requirement: Branch colour
A branch (a direct child of the root) SHALL have a colour chosen from the fixed palette; groups and nodes below it SHALL show it read-only and SHALL NOT have their own colour. Items SHALL have no user-defined order: siblings are listed by creation time and the nodes of a chain by their edges.

#### Scenario: Colour on a branch
- WHEN a user sets a palette colour on a branch
- THEN the branch and everything below it are shown in that colour

#### Scenario: Colour on a non-branch
- WHEN a user sets a colour on a group below a branch or on a node
- THEN the response is 400 `validation`

### Requirement: Sample dataset for new users
When a user is created the system SHALL create a sample tree with English titles, whatever the sign-up locale. Every sample title SHALL be at most 20 characters, and the sample SHALL satisfy every rule of this capability. Its titles SHALL be ordinary user data afterwards.

#### Scenario: Any sign-up language
- WHEN a user signs up with a Russian, Ukrainian or unknown locale
- THEN the sample branches, groups and nodes have English titles

#### Scenario: Sample titles fit
- WHEN the sample tree is created
- THEN no title is longer than 20 characters

#### Scenario: Sample is editable
- WHEN the user deletes or renames a sample item
- THEN the usual rules apply and no sample logic remains

### Requirement: Node status chain
A node has one of not_started, active, done, archived; groups have no status. Allowed: `not_started -> active` (all predecessor nodes `done`), `active -> done`, `active -> archived` (no successors) and the reopen `done -> active`, `archived -> active`. A reopen SHALL be allowed only while every successor is `not_started`; otherwise 409 `reopen_blocked_by_successors` with the started successors in `itemIds`. A reopen keeps `startedOn`, clears the closing date (`completedOn` or `archivedOn` become null), checks no predecessors (they are `done` by the invariant) and runs under the tree lock. Every other transition out of `done` or `archived` is 409 `invalid_transition`.

#### Scenario: Reopen a done node
- WHEN a `done` node whose successors are all `not_started` (or none) gets `to: active`
- THEN the response is 200, status `active`, `startedOn` unchanged, `completedOn` null, version incremented

#### Scenario: Reopen an archived node
- WHEN an `archived` node gets `to: active`
- THEN the response is 200, status `active`, `startedOn` unchanged, `archivedOn` null

#### Scenario: Reopen blocked
- WHEN a `done` node has a successor that is `active`, `done` or `archived`
- THEN the response is 409 `reopen_blocked_by_successors`, `itemIds` lists those successors and nothing changes

#### Scenario: Reopen with a date
- WHEN a reopen request carries `date`
- THEN the response is 400 `validation`

#### Scenario: Reopen of a node that is not terminal
- WHEN an `active` node gets `to: active`
- THEN the response is 409 `invalid_transition`

#### Scenario: Foreign node
- WHEN another user's node is reopened
- THEN the response is 404

#### Scenario: Start requires finished predecessors
- WHEN a user starts a node that has a predecessor node not `done`
- THEN the response is 409 `predecessors_not_done` and the status is unchanged

#### Scenario: No archive from not_started
- WHEN a user archives a `not_started` node
- THEN the response is 409 `invalid_transition`

#### Scenario: Archive with successors
- WHEN a user archives an `active` node that has successors
- THEN the response is 409 `has_successors` listing the successors and nothing changes

### Requirement: Status dates
The system SHALL store the date a node became `active` (`startedOn`), `done` (`completedOn`) or `archived` (`archivedOn`). Each is optional in the transition request and defaults to today in the user's timezone. A supplied date SHALL NOT be in the future, and a closing date SHALL NOT precede `started_on`. Active-node dates MAY be corrected under these checks. Terminal-node dates are frozen until the node is reopened (see Closed nodes are history).

#### Scenario: Defaults
- WHEN a node is started, completed or archived without a date
- THEN the matching date is today in the user's timezone

#### Scenario: Future date
- WHEN a node is completed with a date later than today in the user's timezone
- THEN the response is 409 `invalid_date` and the node is unchanged

#### Scenario: Correcting an active date
- WHEN a user changes startedOn of an active node to a valid date
- THEN the date is updated and the status and edges are unchanged

#### Scenario: Correcting a terminal date
- WHEN a user changes a stored date of a done or archived node
- THEN the response is 409 terminal_node_frozen; reopen before correcting dates

#### Scenario: Closing before starting
- WHEN a node is completed with a date earlier than its `started_on`
- THEN the response is 409 `invalid_date` and the node is unchanged

### Requirement: Dependency edges
Dependencies SHALL be directed edges forming a DAG. For every edge `u -> v`: if `v` is `active`, `done` or `archived`, `u` is a group (entry edge) or `done`; `u` is never `archived`.

#### Scenario: Cycle
- WHEN an edge would close a cycle
- THEN the response is 409 `would_create_cycle`

#### Scenario: Unfinished predecessor for an active node
- WHEN an edge is added from a non-`done` node to an `active` node
- THEN the response is 409 `edge_violates_invariant`

#### Scenario: Edge from an archived node
- WHEN an edge is added whose predecessor is `archived`
- THEN the response is 409 `edge_violates_invariant`

### Requirement: No orphan nodes
The system SHALL remove an edge between two tasks whatever the statuses of its ends (no 409 `edge_violates_invariant` on removal). Every node keeps at least one incoming edge, stored: when the removed edge is the successor's last incoming edge, the server SHALL add the entry edge from the successor's parent group in the same transaction, so the successor becomes an entry node again and keeps its status. Removing the entry edge itself (the parent group as predecessor) while it is the last incoming edge SHALL be 409 `last_incoming_edge` (the edge would be restored at once). Removal cannot violate the edge invariant: an entry edge is always satisfied and no rule needs a predecessor to exist. An unknown edge is 404, also on a repeat. Concurrent removals are serialized by the tree lock.

#### Scenario: Remove a done to done edge
- WHEN a user removes an edge between two `done` nodes
- THEN the response is 204 and the successor's predecessor is its parent group

#### Scenario: Remove an edge with an archived end
- WHEN a user removes an edge from a `done` node to an `archived` node
- THEN the response is 204

#### Scenario: Back to an entry node
- WHEN a node's only incoming edge comes from another node and it is removed
- THEN the response is 204, the node has the entry edge from its parent group, and an `active` node stays `active`

#### Scenario: Rewire
- WHEN a user adds a new incoming edge and then removes the old one
- THEN both succeed and the node keeps only the new edge

#### Scenario: The entry edge is the last one
- WHEN a user removes the entry edge and it is the node's only incoming edge
- THEN the response is 409 `last_incoming_edge`

#### Scenario: Foreign or unknown edge
- WHEN another user's edge, or an edge that does not exist, is removed
- THEN the response is 404

#### Scenario: Two removals
- WHEN the two incoming edges of a node (entry edge and a task edge) are removed concurrently
- THEN at least one succeeds, the other is 204 or 409 `last_incoming_edge`, and the node keeps one incoming edge

### Requirement: Deletion
The system SHALL delete a node without successors together with its edges, support deleting several items atomically, and delete a node with successors only with `recursive=true` when its subtree has no edges from outside the subtree. Deleting a non-empty group requires `recursive=true` and no edge between its descendants and nodes outside it. The root SHALL NOT be deletable.

#### Scenario: Leaf node
- WHEN a node without successors is deleted
- THEN the node and its edges are gone

#### Scenario: Node with successors, not recursive
- WHEN a node with successors is deleted without `recursive`
- THEN the response is 409 and nothing is deleted

#### Scenario: Subtree with an outside edge
- WHEN a recursive delete would remove a node that has a predecessor outside the subtree
- THEN the response is 409 `subtree_has_outside_edges` listing the edges and nothing is deleted

#### Scenario: Batch is atomic
- WHEN one id in a batch cannot be deleted
- THEN none of them is deleted

### Requirement: Create and edit
Groups and nodes SHALL be created with a client-generated UUID and creation SHALL be idempotent by id: repeating a create for an owned id of the same kind returns 200 with the stored item (the body is not compared, and a node repeat is answered before its `predecessorIds` are resolved); an id that belongs to an item of the other kind is 409 `id_conflict`, and an id that belongs to another user is 404 like any foreign resource (its existence is not revealed). A title SHALL follow `Item names`. A new node gets an entry edge from its parent group, or edges from the given node `predecessorIds` (at most 50) instead; each edge is checked against the edge invariant. `PATCH /nodes/{id}` replaces title, deadline and details as a whole (absent clears) and may correct the status dates; a terminal node's deadline or dates cannot be changed (409 `terminal_node_frozen`; unchanged values may be resent). `PATCH /groups/{id}` is partial and carries no details. An optional `version` in PATCH that does not match is 409 `version_conflict`.

#### Scenario: Repeat of a create
- WHEN a create is repeated with an id the user already owns, even after a predecessor named in the first request was deleted
- THEN the response is 200 with the stored item and no second edge exists

#### Scenario: Id of the other kind
- WHEN a node is created with the id of a group, or a group with the id of a node
- THEN the response is 409 `id_conflict`

#### Scenario: Stale version
- WHEN a PATCH carries a version older than the stored one
- THEN the response is 409 `version_conflict` and nothing changes

#### Scenario: Long text goes to details
- WHEN a node is saved with a 20-character title and a 500-character details text
- THEN both are stored unchanged

### Requirement: Serialized mutations
All tree mutations of one user (node and group create, node PATCH, transitions, edge creation and removal, deletion) SHALL run one at a time, so that concurrent requests cannot create a cycle, orphan a node or break the edge invariant.

#### Scenario: Opposing edges
- WHEN `a -> b` and `b -> a` are requested concurrently
- THEN exactly one succeeds and the other is 409 `would_create_cycle`

### Requirement: Closed nodes are history
`done -> done` edges MAY be added and the invariant applies to edges of terminal nodes as to any other. Removal of edges is governed by the requirement "No orphan nodes", not by the status of the ends. A terminal node SHALL be frozen as to its dates: its deadline, `startedOn` and closing date do not change; changing them is 409 `terminal_node_frozen`. Title and details stay editable. The way to correct dates is: reopen, edit, close again.

#### Scenario: Dates of a terminal node
- WHEN a PATCH changes the deadline, `startedOn`, `completedOn` or `archivedOn` of a `done` or `archived` node
- THEN the response is 409 `terminal_node_frozen` and nothing changes

#### Scenario: Title and details of a terminal node
- WHEN a PATCH changes only title and details of a `done` node (dates resent unchanged or absent)
- THEN the response is 200

#### Scenario: Edges of a terminal node
- WHEN an edge into a `done` node is added from a `done` node
- THEN the response is 201 (history correction, as before)

#### Scenario: Correct a date through a reopen
- WHEN a `done` node is reopened, its `startedOn` corrected by PATCH and it is closed again
- THEN each step succeeds

### Requirement: Problem codes
Tree rule violations SHALL be 409 problems with a stable `code`: `terminal_node_frozen`, `reopen_blocked_by_successors` (`itemIds`: started successors), `invalid_transition`, `predecessors_not_done` (`itemIds`: the unfinished predecessors), `has_successors` (`itemIds`: the successors), `invalid_date`, `edge_violates_invariant`, `would_create_cycle`, `last_incoming_edge`, `recursive_required` (`itemIds`: the items concerned), `subtree_has_outside_edges` (`edges`: the blocking edges), `root_not_deletable`, `version_conflict`, `id_conflict`. Malformed input is 400 `validation`: an unknown branch colour, a colour outside a branch, more than 500 ids in a delete or 50 `predecessorIds`.

#### Scenario: Payloads
- WHEN a start, an archive, a delete or a recursive delete is rejected
- THEN the problem carries the `itemIds` or `edges` named above

### Requirement: Export
`GET /api/v1/me/export` SHALL include a `tree` section with the caller's items and edges in the shapes of `GET /tree`, and never another user's.

#### Scenario: Export with a tree
- WHEN a user with a tree requests their export
- THEN `tree.items` and `tree.edges` equal `GET /tree` and contain no item of another user
