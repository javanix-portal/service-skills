-- ============================================================================
-- Skill Tree initial schema. Edited in place until the first deploy (see CLAUDE.md); append-only afterwards.
-- ============================================================================

-- ============================================================================
-- users: minimal local owner/lock row keyed by the IdP UUID subject. No profile or credentials are stored here.
-- ============================================================================
CREATE TABLE users (
  id uuid PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  disabled_at timestamptz
);

-- ============================================================================
-- user_settings: one row per user, created with the user (locale from sign-up, timezone UTC)
-- ============================================================================
CREATE TABLE user_settings (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  timezone text NOT NULL DEFAULT 'UTC',
  locale text NOT NULL DEFAULT 'en' CHECK (locale IN ('en', 'ru', 'uk')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ============================================================================
-- tree_item: groups and nodes of one user's tree. The root is the only item without a parent; its children are the
-- branches. Type-specific data lives in tree_node (nodes) and tree_branch (branches); the composite foreign keys
-- (item_id, kind, user_id) keep a subtype row from pointing at an item of the other kind or of another user. Enum columns hold the Java enum names.
-- ============================================================================
CREATE TABLE tree_item (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL,
  kind text NOT NULL,
  parent_id uuid REFERENCES tree_item(id) ON DELETE CASCADE,
  title text NOT NULL,
  version bigint NOT NULL,
  CONSTRAINT valid_kind CHECK (kind IN ('GROUP', 'NODE')),
  CONSTRAINT valid_title CHECK (length(btrim(title)) BETWEEN 1 AND 20),
  CONSTRAINT node_has_parent CHECK (kind <> 'NODE' OR parent_id IS NOT NULL),
  CONSTRAINT uq_tree_item_id_kind_user UNIQUE (id, kind, user_id)
);

-- exactly one root per user
CREATE UNIQUE INDEX uq_tree_item_root ON tree_item(user_id) WHERE parent_id IS NULL;
-- the tree in creation order
CREATE INDEX idx_tree_item_user_created ON tree_item(user_id, created_at, id);
CREATE INDEX idx_tree_item_parent_id ON tree_item(parent_id);

-- ============================================================================
-- tree_node: the completable unit (the item has kind NODE). started_on is set from active on, closed_on when the node is
-- done or archived (the status says which); closing is only possible from active, so a closed node has both.
-- ============================================================================
CREATE TABLE tree_node (
  item_id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind text NOT NULL DEFAULT 'NODE' CHECK (kind = 'NODE'),
  status text NOT NULL,
  deadline date,
  details text,
  started_on date,
  closed_on date,
  FOREIGN KEY (item_id, kind, user_id) REFERENCES tree_item(id, kind, user_id) ON DELETE CASCADE,
  CONSTRAINT valid_status CHECK (status IN ('NOT_STARTED', 'ACTIVE', 'DONE', 'ARCHIVED')),
  CONSTRAINT started_on_from_active CHECK ((status = 'NOT_STARTED') = (started_on IS NULL)),
  CONSTRAINT closed_on_when_closed CHECK ((status IN ('DONE', 'ARCHIVED')) = (closed_on IS NOT NULL))
);

-- ============================================================================
-- tree_branch: a group directly under the root (the "direct child of the root" rule is kept in code).
-- ============================================================================
CREATE TABLE tree_branch (
  item_id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind text NOT NULL DEFAULT 'GROUP' CHECK (kind = 'GROUP'),
  color text NOT NULL,
  FOREIGN KEY (item_id, kind, user_id) REFERENCES tree_item(id, kind, user_id) ON DELETE CASCADE
);

-- ============================================================================
-- tree_edge: dependency predecessor -> successor. The successor is a node, the predecessor a node or a group
-- (an entry edge). user_id is redundant with the items and exists to scope every query.
-- ============================================================================
CREATE TABLE tree_edge (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  predecessor_id uuid NOT NULL REFERENCES tree_item(id) ON DELETE CASCADE,
  successor_id uuid NOT NULL REFERENCES tree_item(id) ON DELETE CASCADE,
  PRIMARY KEY (predecessor_id, successor_id),
  CONSTRAINT no_self_edge CHECK (predecessor_id <> successor_id)
);

CREATE INDEX idx_tree_edge_successor_id ON tree_edge(successor_id);
CREATE INDEX idx_tree_edge_user_id ON tree_edge(user_id);

-- ============================================================================
-- Spring Session JDBC (spring-session-jdbc 4.1.1, schema-postgresql.sql, verbatim).
-- Not user-owned data: sessions reference users only by PRINCIPAL_NAME.
-- Used with spring.session.jdbc.initialize-schema=never; Hibernate does not map these.
-- On a Spring Boot upgrade that bumps spring-session, diff against the new jar's DDL.
-- ============================================================================
CREATE TABLE SPRING_SESSION (
	PRIMARY_ID CHAR(36) NOT NULL,
	SESSION_ID CHAR(36) NOT NULL,
	CREATION_TIME BIGINT NOT NULL,
	LAST_ACCESS_TIME BIGINT NOT NULL,
	MAX_INACTIVE_INTERVAL INT NOT NULL,
	EXPIRY_TIME BIGINT NOT NULL,
	PRINCIPAL_NAME VARCHAR(100),
	CONSTRAINT SPRING_SESSION_PK PRIMARY KEY (PRIMARY_ID)
);

CREATE UNIQUE INDEX SPRING_SESSION_IX1 ON SPRING_SESSION (SESSION_ID);
CREATE INDEX SPRING_SESSION_IX2 ON SPRING_SESSION (EXPIRY_TIME);
CREATE INDEX SPRING_SESSION_IX3 ON SPRING_SESSION (PRINCIPAL_NAME);

CREATE TABLE SPRING_SESSION_ATTRIBUTES (
	SESSION_PRIMARY_ID CHAR(36) NOT NULL,
	ATTRIBUTE_NAME VARCHAR(200) NOT NULL,
	ATTRIBUTE_BYTES BYTEA NOT NULL,
	CONSTRAINT SPRING_SESSION_ATTRIBUTES_PK PRIMARY KEY (SESSION_PRIMARY_ID, ATTRIBUTE_NAME),
	CONSTRAINT SPRING_SESSION_ATTRIBUTES_FK FOREIGN KEY (SESSION_PRIMARY_ID) REFERENCES SPRING_SESSION(PRIMARY_ID) ON DELETE CASCADE
);
