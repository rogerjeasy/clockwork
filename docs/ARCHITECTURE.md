# Clockwork — Technical Architecture

Version 1.0, 30 Oct 2026. Companion to `PRODUCT.md` and `DESIGN.md`. Platform facts were checked against Atlassian developer documentation on 30 Oct 2026 and are cited in section 22. Decisions marked **[call]** can be changed; each has an ADR in section 20.

---

## 1. Goals and quality attributes

| Attribute             | Requirement                                                                   | How it is met                                                                                             |
| --------------------- | ----------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Correctness of clocks | Due times are exactly reproducible from the anchor, rule version and calendar | Pure, versioned rule engine; golden tests per regime; no LLM in the path                                  |
| Auditability          | Every state change is attributable and tamper-evident                         | Append-only hash-chained evidence log; Confluence record; exportable pack                                 |
| Permission safety     | No user sees more than Jira lets them see                                     | All product reads `asUser`; role model enforced server-side; agent and MCP inherit the caller             |
| Zero egress           | Data never leaves Atlassian                                                   | No `external` permissions; Forge LLMs; exports instead of API submission; qualifies for Runs on Atlassian |
| Responsiveness        | Panel usable in under 2 s; drafts in under 60 s                               | Cached state in Forge SQL; long work on async events; Realtime push                                       |
| Resilience            | Clocks continue when the graph or the LLM is unavailable                      | Degraded modes; idempotent scheduler; retries with backoff                                                |
| Operability           | Admin can see health and fix setup                                            | Health page; structured logs; migration status                                                            |

---

## 2. System context

```
                ┌──────────────────────────────────────────────────────────┐
                │                      Atlassian Cloud site                 │
   Responders   │  Jira Service Management ── incidents, services, orgs     │
   Compliance ──┼─►  Clockwork (Forge app) ◄── Assets (CMDB)                │
   Legal / DPO  │        │  ├─ Forge SQL (per-installation DB)              │
   Executives   │        │  ├─ KVS (config)                                  │
   Auditors     │        │  ├─ Forge LLMs (Claude via Bedrock)               │
                │        │  ├─ Forge Realtime                                │
                │        │  └─ Teamwork Graph API (preview)                  │
                │        ├─► Confluence (Regulatory Records space)           │
                │        ├─► Rovo (agent, actions, skill)                    │
                │        └─► Atlassian MCP server (rovo:mcp)  ◄── Claude /   │
                └──────────────────────────────────────────────────────────┘      Cursor / Slack bot
```

No arrows leave the box. Regulator submission happens outside the app from exported documents and is recorded back in.

---

## 3. Forge manifest (draft)

```yaml
app:
  id: ari:cloud:ecosystem::app/b549a9b3-54d0-4189-98a1-c650315c36f4   # registered 30 Oct 2026
  runtime:
    name: nodejs24.x
    memoryMB: 256          # raise to 512 for the consumers if PDF/ZIP builds need it
    architecture: arm64
  licensing:
    enabled: false          # hackathon build: nothing may be gated for judges' sharing-link installs (ADR-11)

modules:
  jira:issuePanel:
    - key: cw-incident-panel
      resource: ui-panel
      resolver: { function: resolver-panel }
      title: Clockwork
      icon: resource:icons;clock.svg
      displayConditions:
        issueType: [Incident, "[System] Incident"]   # verify exact names at install; also project category = service_desk
  jira:projectPage:
    - key: cw-project
      resource: ui-project
      resolver: { function: resolver-project }
      title: Clockwork
  jira:globalPage:
    - key: cw-global
      resource: ui-global
      resolver: { function: resolver-global }
      title: Clockwork
  jira:adminPage:
    - key: cw-admin
      resource: ui-admin
      resolver: { function: resolver-admin }
      title: Clockwork
  jira:entityProperty:               # as built (ADR-46), instead of the custom fields below
    - key: cw-jql
      entityType: issue
      propertyKey: clockwork.state   # state, nextDue, regimes, open → clockworkState, clockworkNextDue, clockworkRegime, clockworkOpen
  jira:customField:                  # not built: superseded by cw-jql (ADR-46)
    - key: cw-classification        # string, readOnly: app-set summary, e.g. "DORA major; NIS2 significant"
      name: Regulatory classification
      type: string
      readOnly: true
    - key: cw-awareness-at          # datetime, editable by responders (defaults to created)
      name: Regulatory awareness time
      type: datetime
    - key: cw-classified-at         # datetime, readOnly, app-set at confirmation
      name: Regulatory classification time
      type: datetime
      readOnly: true
  jira:workflowValidator:            # as built (ADR-40): function key shortened, forge lint caps keys at 23 chars
    - key: cw-no-close-with-open-obligations
      name: Clockwork – no open regulatory obligations
      function: validator-obligations
      projectTypes: [company-managed, team-managed]
      description: Blocks a transition into a Done status while any obligation still needs a decision or a submission
  trigger:
    - key: cw-app-installed
      events: [avi:forge:installed:app, avi:forge:upgraded:app]
      function: trigger-lifecycle
    - key: cw-issue-created
      events: [avi:jira:created:issue]
      function: trigger-issue
    - key: cw-issue-updated
      events: [avi:jira:updated:issue]
      filter:
        ignoreSelf: true
      function: trigger-issue
  scheduledTrigger:
    - key: cw-clock-tick
      function: sched-clock-tick
      interval: fiveMinute
    - key: cw-migrations
      function: sched-migrations
      interval: hour
    - key: cw-rules-sanity
      function: sched-rules-sanity
      interval: day
  consumer:
    - key: cw-q-impact
      queue: impact
      resolver: { function: consumer-impact, method: run }
    - key: cw-q-draft
      queue: draft
      resolver: { function: consumer-draft, method: run }
    - key: cw-q-evidence
      queue: evidence
      resolver: { function: consumer-evidence, method: run }
    - key: cw-q-seed
      queue: seed
      resolver: { function: consumer-seed, method: run }
    - key: cw-q-drill
      queue: drill
      resolver: { function: consumer-drill, method: run }
  sql:
    - key: cw-db
  llm:
    - key: cw-llm
      model: [claude]
  rovo:agent:
    - key: cw-agent
      name: Clockwork
      description: Regulatory obligations and clocks for incidents
      icon: resource:icons;agent.svg
      prompt: resource:prompts;agent.md
      conversationStarters: [ ...8 from DESIGN.md S13... ]
      actions: [cw-list-obligations, cw-explain-regime, cw-classification-status, cw-impact-summary,
                cw-draft-notification, cw-what-changed, cw-evidence-pack, cw-simulate]
      skills: [cw-skill-clocks]
  rovo:skill:
    - key: cw-skill-clocks
      source: { dir: skills/regulatory-incident-clocks }
      dependencies: { tools: [cw-list-obligations, cw-explain-regime, cw-classification-status] }
  action:
    - key: cw-list-obligations
      name: List open obligations
      function: action-list-obligations
      actionVerb: GET
      description: Lists Clockwork regulatory obligations and clocks for an incident, or across incidents when no key is given
      inputs:
        incidentKey: { title: Incident key, type: string, required: false, description: "Jira key such as INC-412" }
    # ... remaining actions in section 14
  rovo:mcp:
    - key: cw-mcp
      name: Clockwork
      tools: [cw-list-obligations, cw-explain-regime, cw-classification-status, cw-impact-summary,
              cw-what-changed, cw-draft-notification]

  function:
    - key: resolver-panel      ; handler: handlers/panel.handler
    - key: resolver-project    ; handler: handlers/project.handler
    - key: resolver-global     ; handler: handlers/global.handler
    - key: resolver-admin      ; handler: handlers/admin.handler
    - key: trigger-issue       ; handler: triggers/issue.handler
    - key: sched-clock-tick    ; handler: scheduled/clockTick.handler ; timeoutSeconds: 300
    - key: sched-migrations    ; handler: scheduled/migrations.handler
    - key: sched-rules-sanity  ; handler: scheduled/rulesSanity.handler
    - key: consumer-impact     ; handler: consumers/impact.handler   ; timeoutSeconds: 300
    - key: consumer-draft      ; handler: consumers/draft.handler    ; timeoutSeconds: 600
    - key: consumer-evidence   ; handler: consumers/evidence.handler ; timeoutSeconds: 600
    - key: consumer-seed       ; handler: consumers/seed.handler     ; timeoutSeconds: 900
    - key: consumer-drill      ; handler: consumers/drill.handler    ; timeoutSeconds: 120
    - key: trigger-lifecycle   ; handler: triggers/lifecycle.handler
    - key: validator-obligations ; handler: handlers/validator.run
    - key: action-*            ; handler: rovo/actions.*

resources:
  - key: ui-panel   ; path: packages/ui-panel/dist
  - key: ui-project ; path: packages/ui-project/dist
  - key: ui-global  ; path: packages/ui-global/dist
  - key: ui-admin   ; path: packages/ui-admin/dist
  - key: icons      ; path: static/icons
  - key: prompts    ; path: prompts

permissions:
  scopes:
    - read:jira-work
    - write:jira-work
    - read:jira-user
    - manage:jira-configuration          # field context/screen checks in admin; validator event subscription
    - read:incident:jira-service-management
    - write:incident:jira-service-management
    - read:organization:jira-service-management
    - read:servicedesk-request
    - read:cmdb-object:jira
    - read:cmdb-schema:jira
    - read:confluence-content.all
    - write:confluence-content
    - write:confluence-space
    - read:confluence-space.summary
    # Teamwork Graph: one scope per object type a query touches, intermediate hops included (section 8).
    - read:graph:issue:jira              # JiraWorkItem: the incident, linked and prior incidents
    - read:graph:user:atlassian          # AtlassianUser: assignees and owners
    - read:graph:team:atlassian          # AtlassianTeam: owning teams
    - read:graph:page:confluence         # ConfluencePage: runbooks, data inventory
    - read:graph:pull-request:external   # curated jiraWorkItemLinkedExternalPullRequests
    - read:graph:deployment:external     # curated jiraWorkItemLinkedExternalDeployments
    - storage:app
  # No `external` block. This is deliberate (ADR-3).
```

Notes: adding `sql` and `llm` modules forces a major version; do it in the first deploy. Forge Realtime needs no manifest module; confirm during the spike whether a scope is required. Four-eyes before "Record submission" is enforced in the application service, not by a Jira validator, because recording a submission is a Clockwork action rather than a workflow transition. Workflow validator, Teamwork Graph API and rovo:skill are preview features; the app must behave correctly if any is unavailable (section 17).

---

## 4. Runtime architecture

```
Custom UI (React + ADS)  ──invoke()──►  Resolvers (thin)  ──►  Application services  ──►  Repositories (Forge SQL)
      ▲                                                     │                         └►  KVS (config, flags)
      │ realtime subscribe                                  ├──►  Adapters: Jira / JSM / Assets / Confluence / TWG / LLM
      └────────────── Realtime publish ◄────────────────────┤
Triggers (issue events) ───────────────────────────────────►│
Scheduled (5-min tick, migrations, sanity) ────────────────►│
Consumers (impact, draft, evidence, seed) ◄── Queue.push ───┤
Rovo actions / MCP tools ──────────────────────────────────►│
Workflow validator ────────────────────────────────────────►│
```

Rules of the runtime:

- Resolvers never call the LLM or the graph synchronously. They read state, enqueue work, and return. Target budget per resolver call: 3 s typical, 20 s maximum **[call]**, because UI-initiated invocations have the shortest platform timeout.
- Everything that may take longer than a few seconds (impact traversal, draft generation, evidence pack, seeding, migrations) runs on async event consumers with explicit `timeoutSeconds`.
- The scheduled tick is the only writer of clock states; UI actions write events and let the tick (or an immediate in-process evaluation of the same pure function) derive state. This keeps state derivable and idempotent.
- All product API calls use `api.asUser()` except: writing app-owned custom fields, posting internal comments, writing the incident's JQL state (ADR-46), creating the Confluence record, and the scheduler (which has no user). Those use `api.asApp()` and are listed in section 15.

---

## 5. Repository layout

Built in Milestone 0 (30 Oct 2026). The project, global and admin pages share one package and resource, `ui-pages`, which picks its page from the module type and the global page's subpage route (F4.4, F1.1).

```
clockwork/                           git root, Forge app root and backend package
  manifest.yml
  package.json                       npm workspaces ["packages/*"]; backend dependencies; root scripts
  tsconfig.base.json                 strict settings shared by every project (TypeScript 6.0)
  eslint.config.mjs                  one config; layering enforced with no-restricted-imports (regex patterns)
  src/                               backend; Forge's packager resolves function handlers from src/ (ADR-15)
    domain/                          pure: rule engine, clocks, state machines, hashing (from F4)
    services/                        one use case each; depend on ports only
    ports/                           interfaces services need (JiraPort, …)
    adapters/                        http.ts (retry, status mapping) + one folder per system: jira/, jsm/, assets/, confluence/, twg/, llm/, sql/, kvs/
    platform/                        errors, logger, requestContext, capabilities, defineHandler
    handlers/                        composition roots: panel.ts, pages.ts (project and global pages), admin.ts, tick.ts, migrations.ts; later triggers, consumers, rovo
  packages/
    shared/                          @clockwork/shared: v1 contracts, envelope, error codes, schemas, time (Luxon wrapper)
    ui-shared/                       @clockwork/ui-shared: platform boundary, typed client, useQuery/useNow, PageShell, states, formatting
    ui-panel/                        jira:issuePanel surface (Vite, React 18, Atlaskit, Compiled)
    ui-pages/                        jira:projectPage, jira:globalPage (Obligations, Entity profile) and jira:adminPage (Setup, Roles)
    ui-preview/                      local preview with a fake platform + Playwright responsive/axe matrix; never deployed
  rules/                             regime rule documents, JSON Schema and golden tests (from F4)
  config/                            shared Vite/Vitest config for UI packages
  scripts/                           bundle budget, git hook installer, git-hooks/pre-commit
  static/icons/                      module icons
  skills/ prompts/ mcp/              Rovo skill, agent prompt, MCP guidance (from F8/F9)
  docs/                              PRODUCT.md, DESIGN.md, ARCHITECTURE.md, standards/
```

---

## 6. Domain model and Forge SQL schema

Forge SQL is MySQL-compatible (TiDB), isolated per installation, with no foreign keys and **no transactions** (one statement per call). Its limits: SELECT timeout 5 s, 150 DML requests/s, 1 GiB in production and 128 MiB in development.

**What is built (F4.2, F3).** These tables exist, created by the numbered migrations in `src/adapters/sql/migrations.ts`:

- `drill` (v008, F10, ADR-39): the register of drills, for the Drills page and the beat. One row per drill: `status` (starting, running, ended), `doc_json` (scenario, project, entity, compression, who started it, the incident, the run and the end), `report_json`, the beat counter `beat` and `beat_at` (compare-and-set: `UPDATE … WHERE beat = n − 1 AND status = 'running'`), a unique `idempotency_key` with its `request_hash`, `issue_id` (the incident, recorded by compare-and-set the moment Jira creates it, so one drill has one incident) and `restarts` (the watchdog's count, capped). While a drill starts, `beat_at` holds the lease of the one caller creating its incident. The drill's legal facts live on the incident's own chain, not here.
- `seed_job` (v007, F12, ADR-38): one row holding the Northwind demo's job (its steps and what it created) as JSON, written compare-and-set on `version`.
- `impact_catalogue` (v004): one row per installation holding the impact catalogue as a versioned JSON document (ADR-24). Every write is compare-and-set on `version`.
- `setting_event` (v005): site-wide settings as a hash-chained log keyed by `(kind, version)`, one log per kind (`profile`, `roles`, and from F1.2 `catalogue`, whose `impact_catalogue` row (v004) likewise reads as version 0 until the first edit), with a unique `idempotency_key` and a `request_hash` (ADR-33). The latest version is the setting; a save is one `INSERT IGNORE` at the next version. The `entity_profile` row (v002) is read as version 0 of the profile until the first edit and is never written again; its `updated_at` stays the profile's activation time, which the tick reads.
- `incident_event` (v003): keyed by `(issue_id, seq)`. It uses Jira's stable issue id, so the chain survives an issue moving project. It also has a unique `idempotency_key` and a `request_hash`.
- `entity_profile` (v002).
- `evidence_event` (v001): the first, issue-key-keyed version. It held only development test data and is never read.

Forge SQL has no transactions, so the evidence log _is_ the record (ADR-20). Each legal action is one `INSERT` of an event whose payload is the change: a decision, pause, resume, extension, submission or manual obligation. Recording an incident's affected services is an event too (`impact.services_set`, ADR-25); the engine ignores it. An incident's records are a fold of its events, and obligations and clocks are derived on every read by `evaluate()`.

Every mutation runs as one idempotent, optimistically concurrent command (`appendOnce` in `src/services/incident/appendOnce.ts`, shared by the clock and impact services):

1. Look up the idempotency key.
   - Already applied to the same issue with the same content (`request_hash`, a SHA-256 of the canonical request without its key): answer with the current board, so a retry of an action that succeeded never reports a stale-state error.
   - Applied with other content or on another issue: refuse.
2. Load the incident and validate the change against it.
3. Append it exactly after the chain head it was validated against.
4. If another write took that place, reload, re-validate and retry, up to three times.

The primary key therefore enforces the business rules too: two extensions of the same seen deadline cannot both land. `INSERT IGNORE` reports a taken place and a used key alike, so a SELECT tells them apart. Every value is checked against its column first, because `INSERT IGNORE` would otherwise truncate silently and break the hash.

Instants are stored as the exact ISO strings that are hashed, and payloads as `MEDIUMTEXT` canonical JSON.

Migrations run on `avi:forge:installed:app` and `avi:forge:upgraded:app` (major versions only), and from an hourly scheduled trigger. Failures are logged and rethrown. A minor deploy that adds a table triggers neither event, so every handler also builds its SQL client through `createSqlClient()` (`src/composition/sql.ts`), whose first statement in an instance waits for `migrateOnce(migrationRunner)`: the resolvers, the tick, the consumers and the workflow validator all find the new table at once instead of failing until the next hourly run (found after the v008 `drill` table shipped in a minor version). The memo is per instance and a failed run is retried on the next statement. A failed run is reported apart from a failed statement: still `UPSTREAM_UNAVAILABLE` and retryable (a new code would be a breaking enum change), with its own message, "Clockwork is finishing its setup on this site…", because in the first minute after install Forge SQL is often still being provisioned. Every surface's `useQuery` (ui-shared) tries a retryable `UPSTREAM_UNAVAILABLE` again on its own after 2, 4, 8, 16 and 30 s, showing the skeleton with the server's message in a polite live region, and shows the error with Try again only once that minute has not helped.

The tables below are the original design. `decision_record`, `obligation` and `clock` are superseded by ADR-20 and become projections only if cross-incident queries (S9, S10) need them. The draft, approval, submission and contract tables arrive with F5, F6 and F3.

```sql
CREATE TABLE IF NOT EXISTS entity_profile (
  id            VARCHAR(36) PRIMARY KEY,
  name          VARCHAR(200) NOT NULL,
  profile_json  JSON NOT NULL,            -- jurisdictions[], sector_tags[], regulators[], calendars{}, tz
  version       INT NOT NULL,
  updated_by    VARCHAR(128), updated_at DATETIME(3) NOT NULL
);

CREATE TABLE IF NOT EXISTS regime (
  id            VARCHAR(64) NOT NULL,     -- 'eu-dora'
  version       VARCHAR(16) NOT NULL,     -- '2025.02'
  name          VARCHAR(200) NOT NULL,
  jurisdiction  VARCHAR(8)  NOT NULL,     -- ISO 3166 or 'EU'
  rule_json     JSON NOT NULL,            -- validated against regime.schema.json
  builtin       TINYINT(1) NOT NULL DEFAULT 1,
  active        TINYINT(1) NOT NULL DEFAULT 1,
  citations_json JSON NOT NULL,
  updated_by    VARCHAR(128), updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY (id, version)
);

CREATE TABLE IF NOT EXISTS incident (
  issue_key     VARCHAR(32) PRIMARY KEY,
  issue_id      VARCHAR(32) NOT NULL,
  project_id    VARCHAR(32) NOT NULL,
  is_drill      TINYINT(1) NOT NULL DEFAULT 0,
  entity_ids_json JSON NOT NULL,          -- legal entities evaluated for this incident (default: all affected)
  awareness_at  DATETIME(3),
  awareness_locked TINYINT(1) NOT NULL DEFAULT 0,  -- set at first decision; later changes need 'Correct anchor'
  summary_cache_json JSON,                -- what the summary strip renders (recomputed by tick)
  created_at    DATETIME(3) NOT NULL, updated_at DATETIME(3) NOT NULL,
  INDEX ix_incident_project (project_id)
);

CREATE TABLE IF NOT EXISTS incident_context (
  id            VARCHAR(36) PRIMARY KEY,
  issue_key     VARCHAR(32) NOT NULL,
  captured_at   DATETIME(3) NOT NULL,
  facts_json    JSON NOT NULL,            -- normalised facts (section 8)
  provenance_json JSON NOT NULL,          -- fact -> {source, objectRef, query, at}
  degraded_json JSON,                     -- which sources were unavailable
  facts_hash    CHAR(64) NOT NULL,
  INDEX ix_ctx_issue (issue_key, captured_at)
);

CREATE TABLE IF NOT EXISTS decision_record (
  id            VARCHAR(36) PRIMARY KEY,
  issue_key     VARCHAR(32) NOT NULL,
  regime_id     VARCHAR(64) NOT NULL,
  regime_version VARCHAR(16) NOT NULL,
  kind          ENUM('classification','materiality','data_risk','reclassification','declassification') NOT NULL,
  outcome       VARCHAR(64) NOT NULL,     -- 'major','not_major','material','not_material','high_risk',...
  rationale     TEXT,
  facts_hash    CHAR(64) NOT NULL,        -- snapshot used
  decided_by    VARCHAR(128) NOT NULL,
  decided_at    DATETIME(3) NOT NULL,
  supersedes_id VARCHAR(36),
  INDEX ix_dec_issue (issue_key, decided_at)
);

CREATE TABLE IF NOT EXISTS obligation (
  id            VARCHAR(36) PRIMARY KEY,
  issue_key     VARCHAR(32) NOT NULL,
  regime_id     VARCHAR(64) NOT NULL,     -- regime id, or 'manual' for hand-added obligations
  regime_version VARCHAR(16) NOT NULL,
  kind          VARCHAR(48) NOT NULL,     -- 'initial','intermediate','final','early_warning','notice','individuals','customer','manual',...
  counterpart   VARCHAR(200) NOT NULL,    -- regulator or customer org name
  counterpart_ref VARCHAR(128),           -- org id / regulator id
  owner_role    VARCHAR(32) NOT NULL,
  owner_account VARCHAR(128),
  approvals_required_json JSON NOT NULL,  -- ['legal','compliance']
  state         VARCHAR(24) NOT NULL,     -- needs_decision|not_started|running|due_soon|overdue|paused|submitted|amended|closed
  created_from_decision_id VARCHAR(36),
  created_at    DATETIME(3) NOT NULL, updated_at DATETIME(3) NOT NULL,
  INDEX ix_obl_issue (issue_key), INDEX ix_obl_state (state)
);

CREATE TABLE IF NOT EXISTS clock (
  id            VARCHAR(36) PRIMARY KEY,
  obligation_id VARCHAR(36) NOT NULL,
  anchor_kind   VARCHAR(32) NOT NULL,     -- awareness|classification|materiality|submission_of|payment|data_risk|manual
  anchor_ref    VARCHAR(36),              -- decision/submission id
  anchor_at     DATETIME(3),
  mode          ENUM('hard','soft') NOT NULL DEFAULT 'hard',  -- soft = no statutory deadline, target only
  duration_json JSON NOT NULL,            -- {amount, unit:hours|calendar_days|business_days|working_days|months, calendar}
  due_at        DATETIME(3),              -- for soft clocks this is the target instant
  escalation_json JSON NOT NULL,          -- thresholds hit, with timestamps
  paused_at     DATETIME(3), resumed_at DATETIME(3), pause_total_ms BIGINT NOT NULL DEFAULT 0,
  extension_json JSON,
  closed_at     DATETIME(3), closed_by_ref VARCHAR(36),
  INDEX ix_clock_due (due_at), INDEX ix_clock_obl (obligation_id)
);

CREATE TABLE IF NOT EXISTS draft (
  id            VARCHAR(36) PRIMARY KEY,
  obligation_id VARCHAR(36) NOT NULL,
  version       INT NOT NULL,
  fields_json   JSON NOT NULL,            -- {fieldId: {value, origin: ai|human|fact, sources:[...]}}
  missing_json  JSON NOT NULL,
  redactions_json JSON NOT NULL,
  created_by    VARCHAR(128) NOT NULL, created_at DATETIME(3) NOT NULL,
  content_hash  CHAR(64) NOT NULL,
  UNIQUE KEY uq_draft (obligation_id, version)
);

CREATE TABLE IF NOT EXISTS approval (
  id            VARCHAR(36) PRIMARY KEY,
  draft_id      VARCHAR(36) NOT NULL,
  role          VARCHAR(32) NOT NULL,
  approver      VARCHAR(128) NOT NULL,
  approved_at   DATETIME(3) NOT NULL,
  content_hash  CHAR(64) NOT NULL,
  comment       TEXT,
  INDEX ix_appr_draft (draft_id)
);

CREATE TABLE IF NOT EXISTS submission (
  id            VARCHAR(36) PRIMARY KEY,
  obligation_id VARCHAR(36) NOT NULL,
  draft_id      VARCHAR(36) NOT NULL,
  channel       VARCHAR(32) NOT NULL,
  submitted_by  VARCHAR(128) NOT NULL,
  submitted_at  DATETIME(3) NOT NULL,
  regulator_ref VARCHAR(128),
  attachment_ref VARCHAR(128),
  INDEX ix_sub_obl (obligation_id)
);

CREATE TABLE IF NOT EXISTS evidence_event (
  seq           BIGINT NOT NULL,          -- per issue, monotonically increasing
  issue_key     VARCHAR(32) NOT NULL,
  type          VARCHAR(48) NOT NULL,
  payload_json  JSON NOT NULL,
  actor         VARCHAR(128) NOT NULL,    -- accountId or 'system'
  at            DATETIME(3) NOT NULL,
  prev_hash     CHAR(64) NOT NULL,
  hash          CHAR(64) NOT NULL,
  PRIMARY KEY (issue_key, seq)
);

CREATE TABLE IF NOT EXISTS contract_clause (
  id            VARCHAR(36) PRIMARY KEY,
  org_ref       VARCHAR(128) NOT NULL,    -- JSM organization id
  org_name      VARCHAR(200) NOT NULL,
  hours         INT NOT NULL,
  channel       VARCHAR(64),
  source_ref    VARCHAR(256),             -- Assets object or Confluence page
  INDEX ix_cc_org (org_ref)
);

CREATE TABLE IF NOT EXISTS role_mapping (  -- also mirrored in KVS for fast reads
  role          VARCHAR(32) PRIMARY KEY,  -- compliance|legal|dpo|executive|account|auditor
  principals_json JSON NOT NULL           -- [{type:'projectRole'|'group', id}]
);

-- Superseded by v008 (ADR-39): see "What is built" above.
CREATE TABLE IF NOT EXISTS drill (
  id VARCHAR(36) PRIMARY KEY, scenario VARCHAR(64), issue_key VARCHAR(32), started_by VARCHAR(128),
  started_at DATETIME(3), compression INT NOT NULL DEFAULT 60, report_json JSON
);
```

Storage estimate: a heavy incident produces under 2 MB of rows (events, drafts). 1 GiB supports hundreds of incidents per installation; evidence packs are not stored in SQL (ADR-7).

---

## 7. Rule engine

### 7.1 Regime rule document (DSL)

Each regime is a JSON document in `rules/regimes/`, validated by the zod schema in `@clockwork/shared/rules` (`regimeSchema`). `rules/schema/regime.schema.json` is generated from that schema for editors, and a test fails when the two drift (regenerate with `UPDATE_RULE_SCHEMA=1 npx vitest run config/rule-schema.test.ts`). Built-in regimes ship with the app version and are validated again at load; an invalid document stops the app from evaluating anything (ADR-18). Keys are snake_case because rule documents are a stored format people read as JSON; fact paths are camelCase like the rest of the app's data. `rules/regimes/eu-dora.json` is the reference example.

A document has:

- **Identity and validity:** `id`, `version` (`yyyy.MM`), `name`, `short_name`, `jurisdiction`, `effective_from`, `effective_to`. A regime whose `effective_from` is after the incident's awareness date is `upcoming`: shown, never instantiated. One whose `effective_to` has passed does not apply. A regime with `pending {text, citation}` awaits its rule-making (CIRCIA): it is upcoming whatever the date, `effective_from` is then the enactment, and it may have no obligations (ADR-41).
- **`citations`:** `{id, ref, url}`. Every clock and every relief names one by id, and validation rejects unknown ids.
- **`applicability`:** a predicate over the entity's facts, evaluated per legal entity: `{fact, op: anyOf|noneOf|eq, value}` combined with `all`, `any` and `not`. Evaluation is three-valued; only a definite "no" takes a regime out of scope (fail closed).
- **`trigger`:** the human decision that makes obligations required (`decision_kind`: classification, materiality or data_risk) and its `outcomes`, each marked `notifiable` or not. The optional `checklist` (F2) holds the law's classification tests: each `test` is a fact predicate with a `citation` and an optional entity scope (`applies_to`, entity facts only), the `rule` combines tests with `all`, `any` and `at_least {n, of}`, and `verdict` maps a met or not-met rule to an outcome. A judgement checklist (GDPR, SEC) has tests and no rule; a test may name the outcome it `suggests`. `reading` states Clockwork's reading where the text is ambiguous, and `notes` carry cited caveats such as recurring incidents. The optional `event_time` (`{label, help, citation}`, ADR-42) says the law counts from an event the decision records, such as a ransomware payment: a decision with a notifiable outcome then states when it happened, and its decision-anchored clocks run from that time. With `owes_nothing_until_stated` (an event that may never happen, such as an extortion payment, ADR-41) the regime owes and asks nothing for an entity until a decision states the event there, though the board still offers it as decidable.
- **`obligations`:** each with `kind`, `label`, `counterpart` (`{regulator}` from the entity profile, or a named `{party}`), `owner_role`, `approvals`, optional `when` (the outcomes that make it required, defaulting to every notifiable outcome), optional `applies_to` (a predicate over entity facts only, such as HIPAA's covered entity or business associate; fail closed, ADR-41), `clocks`, and optional `closed_day_relief`.
- **Clocks:** `anchor` (`awareness`, the regime's `decision`, or `submission` of another obligation kind), `duration` (`hours`, `calendar_days`, `business_days` with a `calendar`, or `months`), optional `due_time_of_day` for day and month durations, optional `count_from: year_end` for day and month durations (HIPAA's annual log, ADR-41), `mode` (`hard` or `soft`, where a soft clock has a target and never goes overdue), `pausable`, optional `oral_pause_limit_days` on a pausable clock (HIPAA's 30 days, 164.412(b), ADR-41), `backstop`, and `citation`. Several clocks on one obligation resolve to the earliest due instant.
- **`escalation_thresholds`:** the fractions of a clock at which owners are chased (default 0.5, 0.75, 0.9).

Numeric classification thresholds (CDR 2024/1772) are not part of v1's documents yet; they arrive with the F2 checklist and must be transcribed from EUR-Lex with article numbers (section 21). Hand-added obligations belong to the built-in `manual` regime, which the engine defines in code rather than as a document.

### 7.2 Fact vocabulary

Facts are dotted paths, listed with their types in `@clockwork/shared/rules` (`FACTS`): `boolean`, `number`, `text` (one choice) or `text_set`. Rules may only reference facts in the vocabulary, and validation refuses a numeric comparison (`gt`, `gte`, `lt`, `lte`) on anything but a number and a membership test on a number. Entity facts are `entity.sectorTags`, `entity.jurisdictions`, `entity.country` and `entity.annualTurnoverEur`. Incident facts (`INCIDENT_FACTS`, F2) carry a label, help text with its citation, a group, a unit and a scope: `incident` (duration, unauthorised access, data affected) or `entity` (critical functions affected, clients, downtime, costs, and the other consequences for one legal entity). Comparisons follow the texts' words: "higher than" is `gt`, "two or more" is `gte`. Unauthorised access and malicious intent are two facts, because DORA and IR 2024/2690 test them together but a responder often knows one before the other. Their "Suspected" choice is marked uncertain: a test that does not name it stays open instead of failing, so a suspicion never reads as a definite "not met". Duration so far runs from awareness to the Jira resolution date, or to now while the incident is open, and is a lower bound until resolution. Derived values are never rounded, so a threshold is never crossed or missed by rounding. The facts the UK, Canadian, Singaporean, Indian and Australian regimes test (users affected, geographical area, the Information Commission's thresholds, OSFI's characteristics, CERT-In's Annexure I types, SOCI impacts, a ransomware payment) live in `incidentFactsInternational.ts` and are spread into `INCIDENT_FACTS`, so the vocabulary stays one map (ADR-42).

### 7.3 Deterministic due-time algorithm

`computeDue(anchorAt, duration, zone, dueTimeOfDay?, closures)` in `src/domain/time/due.ts` returns the due instant and every step that produced it. "Explain this clock" renders these steps, so a due time is never shown without its working. Days, months and times of day are counted in the counterpart regulator's zone.

- `hours`: `anchorAt + amount × 3600 s` in UTC, so DST cannot affect it.
- `calendar_days`: add days in the zone, keeping the wall-clock time. A time in a DST gap moves to the next valid instant; a repeated fall-back time takes the earlier instant.
- `business_days`: count open days strictly after the anchor's local date, skipping weekends and the calendar's holidays and ad-hoc closures. The due instant is `due_time_of_day` on the last day, or 23:59:59 local. This one rule also covers an anchor on a closed day, because the count starts on, and includes, the next open day (Form 8-K General Instruction B.1). Calendars are computed by rule, not from lists: `us-federal` (5 U.S.C. 6103 with observed days, including a Saturday New Year's Day observed on 31 December), `ie-public` (Organisation of Working Time Act 1997 Schedule 2 with St Brigid's Day), and `weekends`. `uk-working` (England and Wales bank holidays) arrives with the first UK regime that counts working days, with its own golden tests; the NIS Regulations count hours, as do OSFI, MAS, CERT-In and SOCI (ADR-42). Ad-hoc closures, such as an unscheduled SEC closure, are profile data.
- `months`: same day n months later in the zone, keeping the wall-clock time and clamping to month end (31 Jan + 1 month = 28 or 29 Feb). The clamp is recorded as a step.
- **From the year end** (`count_from: year_end`, ADR-41): the count starts at 23:59:59 on 31 December of the anchor's year, in the regulator's zone, recorded as a `set_time_of_day` step, so 45 CFR 164.408(c)'s "not later than 60 days after the end of each calendar year" ends at 23:59:59 on 1 March (29 February in a leap year). The year is the earlier of the entity's and the regulator's at the anchor: a breach discovered on New Year's Eve in Los Angeles, already 1 January for HHS in New York, still belongs to the year it was discovered in, never to the next year's log.
- **Law-enforcement delays** (ADR-41): pauses fold per obligation in `domain/obligations/pauses.ts`. A pause may rest on a law-enforcement `statement`: an oral one ends by itself at the clock's `oral_pause_limit_days` (counted as calendar days in the regulator's zone), a written one at its stated `until`; a later pause on the same obligation ends the earlier one, which is how a written statement replaces an oral one. A pause or resume may act on the regime's other notices for the same entity in the same evidence event (`also`), since one statement delays every notice of the breach (164.412).
- **Backstop clocks:** a clock marked `backstop` runs before the decision and governs only if the decision is recorded before it elapses; otherwise it lapses. This is CDR (EU) 2025/301 Art. 5(2): the DORA initial notification is due 4 h after classification and no later than 24 h after awareness, unless classification itself comes after those 24 h (ADR-17).
- **Clocks run before the decision:** any clock whose anchor is already known (awareness) counts down while the obligation awaits its decision, shown as provisional. An undecided obligation whose clock passes is `overdue`, because the law does not wait for the decision (ADR-17).
- **Closed-day relief:** where a rule grants relief (CDR (EU) 2025/301 Art. 5(4)), a deadline falling on a weekend or public holiday in the entity's country may be met by `until` local time on the next open day. Relief is denied when the rule's `unless` predicate holds or cannot be evaluated, and after an extension. The strict due instant stays _the_ deadline; relief is reported as a separate "latest permitted" instant with its citation (ADR-19). Entity calendars use no weekend substitution, so relief can only ever end too early, never too late.
- **Pauses:** only a clock the rule marks `pausable` can be paused. The service refuses other pauses, and the engine ignores them too, so a stray record can never stop a statutory clock. Finished pauses add their length to the due time. An active pause freezes the obligation (`paused`) only if it began before the deadline, so pausing can never hide a missed one. The service allows one active pause at a time.
- **Extensions:** an explicit new due instant with a justification and who granted it; the latest granted applies and the original is kept. The SEC Attorney General delay (Item 1.05(c)) is an extension, not a pause.
- **Dependencies:** a clock anchored on `submission` of another kind waits (`not_started`) until that submission is recorded. With several submissions of a kind (an updated DORA intermediate report), the earliest anchors the dependant, which gives the earlier deadline. Validation rejects dependency cycles.
- **Decisions:** a decision counts only if its kind is the regime's `decision_kind` and its outcome is one the regime defines. Anything else (a typo, an outcome renamed in a later version) is ignored, so the obligation stays undecided and its running clocks stay visible. A clock anchors on the first decision of the current unbroken run of qualifying outcomes. Re-confirming "major" never moves a deadline later, while a reclassification after a downgrade starts anew. A decision may state when the decided event happened (`occurredAt`, only where the regime's trigger has an `event_time`); the clocks then anchor on the earliest time any qualifying decision on the incident states, across retractions, instead of the time of recording, and the evidence keeps both. A correction to an earlier time moves the deadline earlier; a later statement never moves it later, and the board, the explanation and the notice show the time the clock uses (ADR-42).
- **Effective dates** are compared with the awareness date in the entity's zone. A regime that applies and is in force but has no obligations modelled yet is listed with reason `not_modelled` beside the `not_in_force` ones, so it is never silent.
- **Anchor correction:** before the first decision, editing the awareness field simply recomputes awareness-anchored clocks. After the first decision the field is locked (`awareness_locked`). A Compliance Owner may then run "Correct anchor" with a rationale, which recomputes the affected clocks, re-evaluates escalations and appends an `anchor.corrected` evidence event with the old and new values (F12).

Golden tests in `rules/golden/<regime>.golden.json` pin legal scenarios per regime. Their expected instants were computed separately with Python's `zoneinfo` when each case was written, not by this engine. The scenarios cover DST in Europe/Dublin, Europe/London, America/New_York, America/Toronto and Australia/Sydney, month-end clamping, leap years, Thanksgiving, observed holidays, Friday-evening and Saturday determinations, and DORA relief over weekends and bank holidays. A test fails if a regime with obligations has no golden file. A golden file may name a `profile` (`rules/golden/<name>.profile.json`) instead of the Northwind demo: the international regimes run on seven entities in London, Toronto, Singapore, Kolkata, Sydney and Perth, so the demo profile stays as it is (ADR-42).

### 7.4 State machines

State is derived on every evaluation from the records and `now`, never stored as truth; the stored copy is only a cache for queries and Realtime. An obligation's single state, used for its lozenge, counts and sorting, is one of the following:

- `needs_decision`: awaiting its decision, possibly with a provisional countdown.
- `not_started`: waiting on a submission.
- `running`, `due_soon` (under 25 % of the duration or under 2 h left) and `overdue`.
- `target` and `target_passed`, for soft clocks.
- `paused`, `submitted` and `not_required` (the decision outcome does not require it).
- `amended`, which arrives with F5.

A separate `timing` gives the countdown colour while a decision is pending. Regimes not yet in force are listed as `upcoming` with no obligation. A property test checks that, with the records fixed, no obligation's state moves backwards as `now` advances.

### 7.5 Evaluation pipeline (pure)

`evaluate({ profile, regimes, incident, now }) → { obligations, upcoming, awaitingEvent }` in `src/domain/evaluate.ts`. `awaitingEvent` lists the entities of regimes whose `event_time` owes nothing until stated and that have no event stated yet, which the board offers as decidable (ADR-41). `incident` holds the awareness instant, the entities in scope, and every decision, submission, pause, extension and manual obligation. Each obligation carries:

- a stable key (`entity:regime:kind` or `manual:id`);
- its clocks, with their derivation steps and status (`governing`, `superseded`, `awaiting_anchor`, `lapsed`);
- any relief and adjustments;
- the escalation thresholds crossed so far, together with the window they were measured on (governing clock, start, due).

The tick records fired thresholds per window, so when a different clock starts to govern its owner is chased afresh. Invariant violations in the domain, such as a rule citing an unknown citation in an unvalidated document, throw plain errors. The domain cannot import the platform error taxonomy (layering), so the service maps them to `RuleError`. The same function runs in the resolver (instant feedback after a decision) and in the scheduled tick (durable state and escalations), so what a user sees and what escalates cannot disagree. It is side-effect free and has 100 % branch coverage.

---

## 8. Context Resolver

Produces the Incident Context with provenance for each fact.

| Fact group                                                        | Primary source                                                                                                                                                                                   | Fallback                                                                   | Notes                                                                                                                                                                                     |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `incident.*` (created, summary, priority, status, awareness)      | Jira issue REST (`asUser`)                                                                                                                                                                       | —                                                                          | awareness defaults to created, editable via app field until the first decision                                                                                                            |
| `entities.affected`                                               | Providing entities of the affected services, plus their parents (`parentId` in the profile)                                                                                                      | all entities, while no services are recorded                               | shown on the Impact tab; F2's Confirm modal narrows `entityIds` (ADR-12)                                                                                                                  |
| `services.*` (ids, names, criticality, data categories)           | Clockwork impact catalogue (ADR-24), linked to the incident by an `impact.services_set` event (ADR-25)                                                                                           | —                                                                          | built (F3). Native Affected services and Assets `Service` objects map to catalogue entries later (`externalRef`): JSM Free has no services after 31 Jul 2026 and Assets is Standard+ only |
| `customers.*` (orgs, countries)                                   | catalogue customers reached through affected services, and the incident's Organizations field (`com.atlassian.servicedesk:sd-customer-organizations`, found by type, read with `read:jira-work`) | the services path alone when the field is unreadable (a gap, not an error) | a customer links to its JSM organisation by id; its country lives in the catalogue, not in an org property nobody in JSM can see                                                          |
| `data.*` (categories per service)                                 | catalogue `dataCategories` (closed list in `@clockwork/shared/impact`)                                                                                                                           | —                                                                          | DPO confirms in F2                                                                                                                                                                        |
| `contracts.*` (clauses)                                           | catalogue contracts: notice hours, trigger wording, channel, reference                                                                                                                           | —                                                                          | shown "if triggered" with a due time from awareness; "Track as obligation" adds a manual obligation that keeps the `contractId`                                                           |
| `related.*` (prior incidents, deployments, PRs, runbooks, owners) | Teamwork Graph API (curated fields and persisted Cypher, `asUser`)                                                                                                                               | Jira issue links; Confluence search                                        | degraded flag when TWG unavailable                                                                                                                                                        |

Graph reads use a curated GraphQL field where one exists (`jiraWorkItemLinkedExternalDeployments`, `jiraWorkItemLinkedExternalPullRequests`) and persisted Cypher otherwise. Ad-hoc runtime Cypher (`cypherQuery`) is closed to apps that did not use it during the EAP, which includes Clockwork (developer changelog, 15 Oct 2026). A persisted query is registered once against the app id (`POST /gateway/api/twg/cypher-queries` by an app contributor, with a `paramsSchema`); registering identical Cypher returns the same `queryKey`, so it is safe on every deploy. It runs through `api.asUser().requestTeamworkGraph` as `customQuery(queryKey, queryParams, first)`, with `first` capped at 25, and returns `QUERY_NOT_FOUND` (retryable) for about a minute after registration. Parameters set values only, never labels or relationship types, so each traversal shape is its own registered query. Query keys live in the typed config module.

Example persisted Cypher, with `paramsSchema` `[{ name: 'incidentAri', type: 'ARI', required: true }]`:

```cypher
MATCH (i:JiraWorkItem {ari: $incidentAri})-[r]-(x)
WHERE type(r) IN ['atlassian_work_item_is_linked_to_work_item','atlassian_work_item_mentions_document']
RETURN x LIMIT 50
```

Relationship names must be confirmed against the Teamwork Graph object and relationship references during the spike; the resolver treats unknown relationship types as empty results, not errors.

A scope the admin did not grant is not an error either: the object type is treated as unreadable, a missing scope on any hop empties the whole path, and a traversal that can return several types returns only the granted ones. An empty graph result therefore never counts as proof of absence. The Admin health check runs a probe query against the seeded incident, whose links are known, to report whether graph access works.

Caching (as built in F3): the REST-only context is computed on read, synchronously, in `resolveImpact` (pure, `src/domain/impact/resolve.ts`). A read costs one issue request for the Organizations field, a field-id lookup cached for an hour per function instance, and two SQL reads, well inside the 3 s resolver budget. Anything the resolver cannot establish is returned as a typed gap, never left out. Two parts of the original design wait for their consumers: the stored, hashed context (`incident_context`) arrives with F2, when a decision binds to the facts it saw, and the `impact` queue arrives with Teamwork Graph enrichment, which api.md forbids calling synchronously.

---

## 9. Classification Service

As built in F2 (deterministic; ADR-26):

1. The applicable regimes are those with a checklist in force for each affected entity (from the Impact Context; every entity while no services are recorded, ADR-12).
2. The facts their tests read are resolved (`src/domain/classify/facts.ts`): derived from the incident and its impact where Clockwork can know them (duration so far, critical services of the entity's own affected services, clients and EU member states reached, personal and special-category data), overridden by what people entered (`fact.recorded` events: a value, a forced unknown, or back to derived), otherwise unknown. Derived counts are lower bounds: one that already meets a threshold is met, one below it stays unknown, never "not met".
3. `assess` applies each checklist per entity in three-valued logic and lists the open facts that could still change the verdict, those that settle a test on their own first. The verdict is an assessment ("Meets the criteria", "Facts needed to assess", "Your judgement"), never a decision.
4. Each outcome's clocks are previewed by evaluating a hypothetical decision now, so the confirm dialog states what it starts.
5. On confirmation the decision binds to the facts (ADR-27): the facts hash the person saw must still hold, and the decision event stores the facts, their hash, the rule version and the checklist's assessment.

Forge LLM proposals (`chat` with read-only tools and validated tool-call output, run on a queue with a per-installation budget) are designed but not built: Forge LLMs bill every token, in every environment, to the developer (ADR-26).

---

## 10. Composer

As built in F5.1 (deterministic; ADR-29):

- **Templates** are rule data in `rules/templates/<regime>.json` (`manual.json` for contractual notices), validated by `templateSchema` and `checkTemplate` in `@clockwork/shared/rules`, with a generated `rules/schema/template.schema.json` and a drift test. Each field keeps the law's number, label, description and citation; each report lists the fields it requires (`mandatory`, `conditional` with the law's condition, `optional`) and the obligation kinds it serves. DORA follows Implementing Regulation (EU) 2025/302 Annexes I–II (76 fields, one cumulative template); NIS2 Art. 23(4); GDPR Arts. 33(3) and 34(2); SEC Form 8-K Item 1.05; NYDFS 500.17(a) and (c) with the DFS Portal's questions; HIPAA 164.404(c), the media notice and the HHS breach portal's fields (ADR-41). The draft source `decision.occurredAt` fills the time of a dated event.
- **Fill** (`src/domain/drafts/fill.ts`, pure): `source` (a draft-source path, optionally formatted as `DD:HH:MM` or thousands), `by_report`, `tests_met` (F2 checklist), `mapped` (e.g. sector tags to DORA entity types), `person`, which may name a `prefill` source: known, the field is `filled` from it; unknown or empty, it is the person's to write, as a plain person's field is (ADR-43). Draft sources (`DRAFT_SOURCES`) cover the incident, the obligation's entity (name, country, sector, the ultimate parent's name and LEI, the entity's LEI, reporting currency and contacts, with `entity.contact.primary` as one "Name, email, phone" line), the decision, the earlier report's submission, the impact scoped to that entity, the F2 facts and the tests met; an unknown source makes the field `missing` with where to supply it.
- **Versions** are `draft.saved` evidence events (ADR-20) holding every field's value, origin and sources and `contentHash = sha256(canonical({obligationKey, template {id, version, report}, values}))`, which F6 approvals bind to, so an approval can never match another notice or form. A save is `appendOnce`, refused when based on a replaced version, and records nothing when nothing changed. The Drafts tab merges the latest version with a fresh fill: what people wrote stays; a saved filled value is marked when the facts now differ (clock-driven values such as duration so far excepted); Refill updates only what Clockwork fills.
- **Redaction** (`src/domain/drafts/redaction.ts`) flags Luhn-valid card numbers and IBANs with valid check digits, found among whole groups of characters, plus email addresses and international phone numbers (allowed in contact fields). It never rewrites on its own: "Remove it" saves a new version masked on the server (`v1.drafts.save` with `mask`).
- **Export** (F5.2, ADR-30): `v1.drafts.export` (`draft.view`) builds a saved version, never unsaved edits, into a file on the server. The pure `noticeDocument` (`src/domain/drafts/export.ts`) puts every field of the report in the form's order, masks flagged details (contact fields keep email addresses and phone numbers), writes each value in words (choices by label, times in the regulator's zone with UTC) and lists the required fields still empty; the export is refused while any is. JSON (`clockwork.notice.v1`) carries the template, report, version, content hash and one entry per field (`id`, `label`, `required`, `value`, `valueLabel` for codes and instants). The PDF comes from the `NoticeRendererPort` adapter (`src/adapters/pdf/noticePdf.ts`, `pdf-lib` with standard Helvetica, ADR-6): A4, wrapped text over as many pages as it needs, a footer on every page with the version, the hash, the export time and the disclaimer. Characters outside Helvetica's Windows-1252 set lose their accents or become "?", and the PDF then says the JSON has the exact text. Each export is a `draft.exported` evidence event (obligation, version, hash, format, masked count, who, when) written through `appendOnce`; the browser receives base64 and downloads it.
- **Filing from the draft** (F5.2): "Record submission…" opens the submission dialog with the saved version; `v1.obligations.recordSubmission` takes an optional `draft {version, contentHash}`, refuses a version that does not exist or whose hash differs, and stores it on the submission, so the record says which text was filed.
- **Approvals** (F6.1, ADR-31): `v1.drafts.approve` (`draft.approve`) takes the version, the content hash the approver saw, the role and `attested: true`; it is a `draft.approved` evidence event written through `appendOnce`. The rules are pure (`src/domain/drafts/approvals.ts`): a role the obligation's `approvals` name, held by the caller, once per version; one role per person per version; never by an author of the text, that is anyone who saved a version since the last one with every approval (`authorsOf`, four-eyes); only the latest version, saved on the current edition of the form, with its required fields complete (`missingRequired` and `onCurrentEdition`, shared with export). The Drafts view carries `selected.approval` (required roles, every approval, `canApproveAs`, `blocked`) and each obligation's `approval` status; the board carries `approval {version, approved[{role, by, at}]}`, numbers and people only. `v1.obligations.recordSubmission` computes the roles missing on the version it names (all of them when none is named) and then requires `withoutApproval {reason}`, stored as `unapproved {roles, reason}` on the submission. Exports carry `approvalsRequired` and `approvals` in the JSON and "Approval:" lines in the PDF heading.
- **Requests and withdrawals** (F6.2): `v1.drafts.requestApproval` (`draft.edit`) records an `approval.requested` event (version, missing roles, accounts mentioned) through `appendOnce`, then posts one internal comment as the app. The idempotency key is checked before any rule or Jira search; only the call whose request the stored record holds posts, so neither a retry nor a concurrent duplicate asks twice. A comment Jira refuses is recorded as `approval.request_unposted` (and logged): the tab then says nobody was notified, the 10-minute wait ignores that request, and a retry answers `notified: false` from the record. A function that dies between the two writes leaves a request that reads as sent; the comment's absence on the issue is then the only sign. Those asked are the holders of a missing role (`AccessPort.holders`: until role mapping, the project's active administrators from `GET /rest/api/3/user/permission/search` as the user), minus the requester, the authors and anyone who approved the version, at most 10; with nobody to ask, nothing is recorded. Requests for one version wait 10 minutes. `v1.drafts.withdrawApproval` (`draft.approve`) records `draft.approval_withdrawn` for the caller's own standing approval of the latest version, before filing; `approvalsOf` drops withdrawn approvals, so every check, the board, the wall and exports stop counting them. `approvalProgress` (`domain/drafts/approvals.ts`) is the one reading of a notice's progress for the board, the wall and the tick.
- The Confluence record is built (F7.3, §11 and ADR-36); the export design below is kept as the original intent: exports are downloads (ADR-30), and the record carries the evidence pack.

- Templates live in `rules/templates/*.json`: ordered fields with `id`, `label`, `type`, `required_in` (initial/intermediate/final), `max_len`, `fill` strategy (`fact:<path>`, `computed:<fn>`, `llm`), and `sources` hints.
- Pipeline (on `draft` queue): load context, previous versions and submissions → fill `fact` and `computed` fields deterministically → for `llm` fields call Forge LLMs with tools `get_fact`, `get_previous_field(version, id)`, `list_sources`; the response schema is `{fieldId, value, sources[]}` per field; values without at least one source are rejected and the field marked missing → redaction pass (regex and allow-lists for account numbers, card PANs, emails, names unless the field is a contact field) → persist `draft` with `content_hash = sha256(canonical(fields))` → evidence event → Realtime.
- Diff: field-level JSON diff between versions, rendered in the UI.
- Export: PDF via `pdf-lib` in the `evidence` consumer **[call]** (pure JS, no native deps, runs in Forge), JSON export of the fields, both attached to the incident's Confluence Regulatory Record page (`asApp`, restricted space) and referenced from the draft; the Jira issue receives a link comment only, so draft content never reaches users without a draft role (ADR-7).
- Approval invalidation: any change to `fields_json` creates a new version; approvals bind to `content_hash`; "Record submission" requires approvals for the exact hash.

---

## 11. Evidence Service

- `append(issueKey, type, payload, actor)`: in one SQL transaction read `MAX(seq)` and `hash` of the last event for the issue, compute `hash = sha256(canonical({seq, issue_key, type, payload, actor, at, prev_hash}))`, insert. Genesis `prev_hash` is 64 zeros. Canonicalisation is JSON with sorted keys and no whitespace.
- Verification: `verify(issueKey)` recomputes the chain; the UI can also verify client-side from the exported JSON.
- **As built (F7.1, F7.2, ADR-35):** `IncidentStorePort.chain` reads every row exactly as stored (key at the time, type, payload, actor, time, both hashes) without throwing on content, so a damaged row is shown and fails verification. `domain/evidence/timeline.ts` describes each event in words (one catalogue, `EVIDENCE_COPY` in `@clockwork/shared`), `report.ts` writes the record for the PDF, `pack.ts` holds the log as hashed, the decision records, the manifest and `VERIFY.txt`. `EvidenceService` (`services/evidence/`) serves `v1.evidence.get`, `v1.evidence.verify` (every hash recomputed on the server; the service logs a broken chain as `evidence.chain_broken`, whoever asked: the panel or the agent) and `v1.evidence.exportPack` (`pdf-lib` through `EvidenceRendererPort`, `fflate` through `ArchivePort`; filed notices built by the notice export's own code, masked the same way). The pack is built before its `evidence.pack_exported` event is recorded through `appendOnce`, so a pack refused as too large (over 3 MB) is never on the record as taken; the event names the last event the pack covers.
- Confluence record: `evidence` consumer renders ADF (Atlassian Document Format) for the Regulatory Record page and updates it (debounced 30 s per incident) using Confluence REST v2 `asApp`; page id stored on `incident`.
- Evidence pack: ZIP built in memory (`fflate`) with PDF timeline, submitted documents, decision records and the JSON chain; attached to the Confluence Regulatory Record page, with a link comment on the incident (ADR-7).
- **As built (F7.3, ADR-36):** every append to an incident's chain queues a sync on the `regulatory-record` queue, 30 s later and one job at a time (`withRecordSync` wraps the incident store in the panel and tick roots, so no service knows the record exists); "Update now" in the Evidence tab queues one at once. The consumer (`handlers/record.ts`, async events 2.x: a plain function that reads `event.body`) runs `RecordService` as the app: it creates the `CWRR` "Regulatory Records" space the first time (v2 `POST /spaces` with role assignments for the app and the groups mapped to the evidence roles, which drops the default access; a private v1 space where the site has no space roles yet), writes the page "INC-412 · Regulatory Record" in ADF from the same `EvidenceReport` as the pack's PDF, keeps the page id in `record_state` (v006) before uploading anything, posts one internal link comment when it first creates the page, then uploads the evidence pack as a new version of one attachment and each filed notice's PDF once. Uploads are v1 multipart built by hand, without a `comment` field (Confluence refused one: "Must be same number of attachment files and comments"). The chain head the page shows is stored, so a repeated job does nothing. Confluence unreachable leaves the evidence in SQL and the state `unavailable`; the Evidence tab and the Setup page say how to connect it. Clockwork never writes to a space it did not create (anyone allowed to create spaces could make a `CWRR` first): it takes the next free key, `CWRR2` to `CWRR9`, and starts a fresh space if its own bookkeeping is lost. A changed role mapping queues a readers job, and every incident sync reconciles the readers too, so a lost job never leaves a removed group reading the space; Clockwork adds and removes only the groups it granted (project roles cannot be granted in Confluence). The link comment is tracked in the bookkeeping, so a failure after the page is created never loses it; a refusal part-way is recorded as `unavailable`, so the tab never waits on it. The Setup page's "Give me access" creates the space if needed and makes the Jira admin its admin.

---

## 12. Scheduling and asynchronous work

- **Clock tick (`fiveMinute`, `timeoutSeconds: 300`, `handlers/tick.run`)** finds its candidates two ways:
  - incidents created in the last 90 days, with one JQL search as the app (issue types named `Incident` or `[System] Incident`, by id, newest first, at most 500);
  - incidents with evidence events in the last 180 days, whose clocks may hang on a later decision, submission or extension (read by id, at most 500).

  It reports when a cap cut the list short. The finder is `trackedIncidents` in `src/services/incident/`, shared with the pages across incidents (F4.4), which search the same way **as the user**, showing at most 200 recent and 200 older incidents; so the wall and the escalation comments never disagree. Jira's enhanced search leaves out ids the caller cannot see (or that no longer exist) rather than failing the query. It evaluates each incident with the same pure `evaluate()` the board uses. For each obligation it records one `clock.escalated` event, at the highest threshold crossed, unless a threshold as high is already recorded for the same window. A window is the governing clock, its start and the extension in force. The due time is left out, so a pause, a calendar fix or a regime version never re-chases, while a new clock or a granted extension does (design D9). A tick that ran late chases once, at the current level. It then posts one internal comment per incident that @mentions each owner. Mention order: the obligation's named owner, else whoever made its decision, else the assignee.
  - **Undecided clocks are chased lightly.** A clock that runs before its decision (ADR-17) may never bind, since most incidents are not notifiable. Its owner is told once, at the first threshold, that a decision is needed, and again only if the clock runs out. Once the decision makes it binding, every threshold counts again.
  - **Nothing from before setup.** Thresholds crossed before the entity profile was set up are history, not news. The board shows them, but nobody is chased for them, so setting up Clockwork on a busy site does not flood it with comments.
  - **At most once.** The event is written before the comment, under an idempotency key derived from the issue, obligation, window and threshold. A duplicated tick finds the key taken and stays quiet, so nobody is chased twice. Whatever a run recorded is commented on even if a later step fails. A comment Jira refuses is logged, not retried; the board still shows the state.
  - **Notice status (F6.2).** A paragraph for an obligation whose rule asks for approval ends with where its notice stands ("Notice: version 3, awaiting approval by Legal Approver."), read from the same evidence with `approvalProgress`; never draft text. Like the board, it counts approvals only: it does not re-check the form edition or the required fields, which the Drafts tab and the filing check do.
  - **No Realtime from the tick.** Forge accepts a publish only from a function the frontend invoked. Panels derive state from `now` every second, so they turn amber and red on their own.
  - **Failures are isolated** per incident and logged with the issue key. Scheduled triggers are not retried; the next run catches up.

- **Drill beat (`drill` queue, consumer `cw-drill-consumer`, function `drill`, `timeoutSeconds: 120`; F10, ADR-39).** A drill's start is a `drill_started` change on its incident's chain (`startedAt`, `compression`, `stopsBy`), so every reader computes the same virtual time: `virtual = startedAt + (real − startedAt) × compression`, standing still from the drill's end or `stopsBy` (`virtualEpochMs` in `@clockwork/shared/clock`). Starting a drill pushes beat 1 with a 15 s delay. Each beat `{drillId, beat}` first claims its number in the `drill` table (compare-and-set from `beat − 1`), so a redelivered or duplicated event does nothing. It then runs the same escalator as the tick on the drill's virtual time, as the app, and ends the drill when its chain already holds an end, when every obligation is closed (`completed`), or when `stopsBy` has passed (`time_limit`); otherwise it pushes the next beat when the drill's clock next crosses an escalation threshold or a deadline, at most 15 s and at least 1 s later in real time, trying the push once more if it fails. A beat that fails is still followed by the next one, until 5 minutes past `stopsBy`; after that the watchdog alone retries. Ending writes `drill_ended` on the chain, then the report on the row. The 5-minute tick ignores drills, including an incident stamped as one whose start has not reached its chain. Its watchdog restarts any running drill whose last beat is more than 2 minutes old (a lost event), at the next beat number with no delay, up to 12 times per drill, then logs `tick.drill_exhausted`; and it finishes a start left `starting` for 2 minutes on the incident Jira created for it, or closes it when Jira never did.
- **Queues:** `impact`, `draft`, `evidence`, `seed`, `drill` (the drill beat carries `{drillId, beat}`, idempotent by its claimed beat number). Push ≤50 events/200 KB per call; events carry `{issueKey, requestId, attempt}`; consumers are idempotent by `requestId` (stored in KVS with 24 h TTL). Retries: return `InvocationError` with `retryAfter` (backoff 30 s → 900 s) for LLM or API rate limits; at-least-once delivery is assumed everywhere.
- **As built (F12, ADR-38):** the `seed` queue carries the Northwind demo's job, one step per event (`{runId, step}`), one at a time per installation (`concurrency {key: 'seed', limit: 1}`), consumed by `cw-seed-consumer` (`handlers/seed.ts`, 300 s) as the app. The job's state lives in `seed_job` (v007), so a redelivered or stale event does nothing; the Setup page polls `v1.seed.get` every 3 s while it runs.
- **Migrations:** single `migrationRunner` chain executed by `sched-migrations` (hourly) and immediately after install via the `seed` queue (which first runs migrations, then seeds if requested). DDL idempotent, 60 s retry wrapper.
- **Install (`avi:app:installed`) and admin actions** enqueue work rather than doing it inline.

---

## 13. Realtime

- One channel, `clockwork:board:v1` (`BOARD_CHANNEL` in `@clockwork/shared`). Forge scopes it by default to the module and issue the panel is open on, so the name carries no id.
- After every successful legal action, and when the demo profile is loaded, the resolver publishes `{type: 'board.changed', by: accountId}`. The payload carries no incident data: panels re-fetch the board through the resolver, which checks access as usual. A failed publish is logged and never fails the action.
- Panels subscribe through the platform interface on mount and unsubscribe on unmount. They ignore the echo of their own account's action, re-fetch on a teammate's, and show "A teammate changed this incident".
- A signal can be lost (a refused publish or a dropped socket), so panels also poll every 5 minutes while subscribed, and every 60 s when subscribing fails.
- Every board a panel asks for or receives is numbered. A board older than the one shown is dropped, whatever order the answers arrive in.
- Only resolvers publish (see the tick in section 12). Realtime needs no manifest module or scope.

---

## 14. Rovo agent, actions, skill and MCP

Actions (all `function`-backed; `context.accountId` is used for permission checks, never an input):

| Key                        | Verb    | Inputs                                   | Returns                                                          |
| -------------------------- | ------- | ---------------------------------------- | ---------------------------------------------------------------- |
| `cw-list-obligations`      | GET     | `incidentKey?`                           | obligations with due times (user tz + UTC), owners, state, links |
| `cw-explain-regime`        | GET     | `regimeId`, `incidentKey?`               | plain-language rule, tests status, citations                     |
| `cw-classification-status` | GET     | `incidentKey`                            | checklist with facts present/missing, proposals, decisions       |
| `cw-impact-summary`        | GET     | `incidentKey`                            | the Impact Graph summary with sources and degraded flags         |
| `cw-what-changed`          | GET     | `obligationId` or `incidentKey` + `kind` | field-level diff since last submission                           |
| `cw-evidence-pack`         | TRIGGER | `incidentKey`                            | enqueues pack build, returns link when ready                     |
| `cw-draft-notification`    | CREATE  | `obligationId`                           | enqueues draft generation, returns draft link                    |
| `cw-simulate`              | CREATE  | `scenario`, `entityId?`, `compression?`  | creates a DRILL incident and returns its key                     |

As built (F8, F9, ADR-37): every action is `GET`, including `cw-draft-notification` (it returns the deterministic prefill and saves nothing) and `cw-evidence-pack` (it verifies the chain and points to the Evidence tab and the Confluence record; no pack is built). The user is `context.principal.accountId` (the action's second argument). Inputs are the `v1.agent.*` contracts in `shared/src/contracts/v1/agent.ts`: `incidentKey` is optional on every action and falls back to the issue in `payload.context.jira`, except on `cw-list-obligations`, where no key means every incident the user can see (at most 50 incidents and 200 obligations, drills last, then overdue and due-soon clocks first, so the cap never cuts one for something less urgent; an incident the cap leaves nothing of is left out, never listed empty, and `omitted` counts the incidents and obligations not listed); `cw-what-changed` and `cw-draft-notification` take `obligationId` (`INC-412/northwind-payments:eu-dora:initial`, because obligation keys are unique per incident only) or `incidentKey` + `kind` + `regimeId?`. The manifest's `action` and agent `function` modules are generated from `src/handlers/agentActions.ts` and the contracts by `npm run manifest:actions`; `agentManifest.test.ts` fails on drift. `handlers/agent.ts` builds each action with `defineAction` (`platform/actionInvocation.ts`), the sibling of `defineHandler` that reads the Forge invocation and then runs the same steps inside a consent watch (`platform/consent.ts`): Forge documents that a third-party MCP client's asUser() calls fail until the user has a consent entry under Connected apps, so Forge's `NeedsAuthenticationError`, or a 401/403 on the invocation's first asUser call, answers `CONSENT_REQUIRED` with how to grant consent. The panel and the actions build their services from one memoised `composition/coreServices.ts`; only the panel passes the PDF and ZIP renderers, so the actions never load them. Answers are built in `services/agent/` from the panel's services and copy catalogue `AGENT_COPY`. `cw-simulate` is a catalogue entry, a contract, a handler and `npm run manifest:actions` away.

Agent prompt (`prompts/agent.md`): role, answer format, refusal of legal opinions, DRILL prefix rule, instructions to call `cw-classification-status` before answering "should we report", and to always end with the next action and owner. `followUpPrompt` suggests the next obligation.

Skill `regulatory-incident-clocks/SKILL.md`: when to use each action, how to read states, how to handle "no incident key" (ask), and error handling; ≤500 lines; `allowed-tools` lists the three read actions.

MCP (`rovo:mcp`, ≤50 tools): exposes the six read or draft actions; `cw-simulate` and `cw-evidence-pack` are excluded from MCP **[call]** to keep external agents from creating incidents. Admins enable external MCP per installation; clients authenticate via OAuth 2.1 and act as the user. The repo ships `mcp/skill.md` for Claude/Cursor users.

As built: the skill's `allowed-tools` and `dependencies.tools` list the six read and draft actions (the evidence action stays with the agent). `app.rovo` (tag `cw`, a description and keywords), mandatory for `rovo:skill` and `rovo:mcp` from 5 Jan 2027, is declared since the Forge CLI 16 upgrade (CLI 15.0's lint rejected it); the tag prefixes the skill name, `cw-regulatory-incident-clocks`.

---

## 15. Security model

- **Scopes**: the list in section 3, no `external` fetch. As built (F3): `read:jira-work`, `write:jira-work`, `read:jira-user`, `manage:servicedesk-customer` and `read:servicedesk-request`, each commented in `manifest.yml` with the APIs that need it. F1.1 adds `manage:jira-configuration`, for `GET /rest/api/3/role` (the Roles page's project roles) and `GET /rest/api/3/group/member` (who holds a role mapped to a group). F7.3 adds the granular Confluence scopes for spaces, space role assignments, pages and attachments, `read:configuration:confluence` (the site's space-role mode) and `read:confluence-user` (the app's own account), each commented in `manifest.yml`. Installation requires org admin because of Teamwork Graph scopes.
- **asUser vs asApp**:

| Operation                                                | Identity | Reason                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| -------------------------------------------------------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Read incident, services, orgs, Assets, Confluence, graph | asUser   | permission inheritance                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Set app-owned custom fields                              | asApp    | fields are read-only for users                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Post internal comments, attach exports                   | asApp    | system actor; comments are internal (`sd.public.comment` property, `write:jira-work`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Create/update Regulatory Record page and space (F7.3)    | asApp    | restricted space owned by the app, permissions granted to mapped roles                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Scheduled tick                                           | asApp    | no user context; finds recent incidents by JQL with `read:jira-work`, then app data only                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Read a mapped project role's members on a project (F1.1) | asApp    | needs Administer projects, which a caller checking their own roles lacks; only the roles the mapping names, cached with the caller's access                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| List a mapped group's members (F1.1)                     | asApp    | only to @mention approvers in a request the caller may make (`draft.edit`); needs Browse users and groups                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Workflow validator (F11, ADR-40)                         | asApp    | Jira invokes it with no user context; reads only the target status's category and the issue's created time and labels (`read:jira-work`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Rovo actions and MCP tools (F8, F9)                      | asUser   | the incident a payload names is read as the user before use (api.md step 4); never an asApp fallback, even when an MCP client lacks consent                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Load or remove the Northwind demo (F12, ADR-38)          | asApp    | the `seed` consumer has no user; it runs only a job a caller with Administer Jira started (`settings.manage`). It creates the demo's issues stamped with the `clockwork.demo` issue property, resolves them, deletes only issues the job noted that still carry their stamp, creates and deletes the JSM organisations it made, saves the demo's profile, catalogue and role mapping, and records the demo's evidence as the app's account                                                                                                                                                                                                                                       |
| Create an incident project (F12)                         | asUser   | `POST /rest/api/3/project` as the Jira admin, who becomes its lead                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Drill beat: find, evaluate and comment on a drill (F10)  | asApp    | no user context; the same work as the tick, on the drill's own incident. The drill's incident is created as the user (`drill.run`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Find a drill's incident by its stamp (F10)               | asApp    | a start whose answer from Jira was lost, retried by its caller or finished by the watchdog; searches only `clockwork-drill` issues in the drill's project, matched by the `clockwork.drill` property                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Write the incident's JQL state (ADR-46)                  | asApp    | Clockwork's own derived state, which a person may lack Edit issues to write: `PUT /rest/api/3/issue/{id}/properties/clockwork.state` (`write:jira-work`) after every change to an incident's chain that the caller was already allowed to make and from the demo seed, and from the tick wherever Jira's copy (read in the tick's own search) differs from the board; the issue's Created time and drill stamp are read the same way (`read:jira-work`). The document holds the state, next due time, regime short names and open count, never incident text, grounds or notice words, because anyone who can browse the issue can read its properties. Drills are never written |

- **Roles**: resolved server-side on every resolver and action call, checked against the one policy in `src/domain/access/policy.ts`. The board's `access.can` flags come from the same policy, so the UI offers exactly what the server allows. As built (F1.1, ADR-33): a mapped role is held through its groups (`GET /rest/api/3/myself?expand=groups`, as the user) or its project roles on the incident's project (the role's actors, read as the app, matched by account or by group); a role with nothing mapped falls to callers with _Administer projects_ on the project, for Compliance, Legal and DPO only. Site-wide settings use site roles: only group grants count, since a project role grants a role on one project. The Entity Profile is edited by Jira admins and by Compliance Owners granted through a group (`profile.edit`), the impact catalogue also by Account Owners granted through a group (`catalogue.edit`, F1.2); anyone may read both (`settings.view`); Setup and Roles are for Jira admins (`settings.manage`), on the admin page's own resolver (`resolver-admin`). Loading the demo profile writes site-wide configuration, so it needs the _Administer Jira_ permission; roles from this bootstrap never count for it. This is design D6, checked with `GET /rest/api/3/mypermissions` as the user. The same `mypermissions` call reads _Edit issues_, which grants `impact.edit` (recording an incident's affected services, ADR-25); no Clockwork role stands in for it. A manual obligation that tracks a contract clause is checked against the catalogue: the clause must exist, the notice must go to its customer and a clause is tracked once per incident; only then may the Account Owner add and file it (F3 D17). Answers are cached for 5 minutes per account and project, in memory per function instance. The UI only hides; the backend enforces. Roles: compliance, legal, dpo, executive, account, auditor. The evidence record and pack (`evidence.view`, `evidence.export`, F7) are for Compliance, Legal, the DPO, Executives and Auditors, checked by the panel resolver and again by the service; Executive and Auditor are held only through their mapping.
- **Drafts** (F5): `draft.view` and `draft.edit` for Compliance and Legal on every regime, the DPO on data-risk regimes and the Account Owner on contract notices (`allowsDraft`); the panel resolver admits anyone holding some drafting role and the service checks each obligation's own regime. Draft values never travel in the board, the wall, comments or logs; the board carries only `access.can.draft`.
- **Pages across incidents** (F4.4, `resolver-pages`): the project page and the Obligations wall find incidents with JQL **as the user**, so Jira returns only issues the caller may browse, and read evidence only for those (`loadMany`, 50 issues per SELECT). The project comes from the module's context (`jira:projectPage`), never the payload. They are read-only: their resolver serves only `v1.wall.get` and denies every other capability.
- **Auditors**: Clockwork never serves data about an incident the caller cannot open in Jira. The auditor surface is the restricted Confluence Regulatory Records space (pages, submitted drafts and evidence packs are attached there), whose permissions the app grants to the mapped auditor principals at creation.
- **Approvals** (F6.1): the panel resolver admits `draft.approve` to anyone who may draft some notice; the service then requires the role the obligation's rule names, held by the caller, who must be able to draft that notice and must not have saved the version (ADR-31). Under the project-admin bootstrap one person holds every role, so four-eyes needs a second project admin until role mapping ships. A request for approval (F6.2) finds who to ask with Jira's permission search as the user, and posts its comment as the app, like escalations; the comment carries no draft text. The search needs Jira's _Browse users and groups_; a caller without it may get an empty list and read "No one else can approve". Under the project-admin bootstrap the requester is an admin, so this matters only once F1 lets others request.
- **Drafts** are returned only to roles allowed by the regime; the agent and MCP use the same checks. As built (ADR-37): `handlers/agent.ts` checks capabilities with the panel's role policy, and the services check each obligation's own regime again; "what changed" shows the text of the notice a report follows only to someone who may draft that notice too.
- **Prompt-injection posture**: incident text is untrusted. The LLM has read-only tools, strict output schemas, and cannot change state; outputs are validated and shown as proposals/drafts; humans approve; approvals bind to hashes.
- **Data handling**: Forge LLMs keep prompts inside Atlassian (Bedrock, no training). No secrets are stored; no webhooks. Logs never include draft content or PII (structured logging with field allow-list).
- **Regulator contacts** (decided 6 Dec 2026, after a security review): an entity's `contacts` in the Entity Profile are people's names, emails and phone numbers. `v1.profile.get` and `v1.profile.save` return them only to callers who may edit the profile (`profile.edit`); for everyone else `ProfileService` drops them before the answer is validated (`contacts` is optional in the schema, so their absence is valid, and the page shows them only when present). `settings.view` is not widened. The LEI and the reporting currency are business identifiers and stay visible to every reader. Every other answer that names entities carries ids and names only. Notices still carry the contacts the regulator needs, behind `draft.view`, and contact fields keep emails and phone numbers through redaction by design. Contacts are never logged.
- **Integrity**: evidence hash chain; approvals and submissions reference content hashes; exported pack includes the chain for offline verification.
- **Tenant isolation**: Forge SQL and KVS are per installation by platform design.

---

## 16. Performance and limits budget

| Concern            | Platform limit (30 Oct 2026 docs)                                                                                 | Clockwork budget                                                                                                |
| ------------------ | ----------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Function runtime   | default 55 s; up to 900 s with `timeoutSeconds` (consumers/scheduled); UI-initiated calls are shorter in practice | resolvers ≤ 3 s typical, never call LLM/graph synchronously                                                     |
| Forge SQL          | SELECT 5 s; DML 10 s; 150 DML req/s; 4 MiB response; 200 tables; 1 GiB prod                                       | ≤ 12 tables; paginate wall queries (200 rows); evidence pack built from streamed pages                          |
| Async events       | 50 events / 200 KB per push; delay ≤ 15 min; retention 24–96 h; at-least-once                                     | one event per job; idempotent consumers                                                                         |
| Scheduled triggers | ≤ 5 per app; `fiveMinute` minimum; no retry; duplicates possible                                                  | 2 used (migrations hourly, clock tick); idempotent tick                                                         |
| Forge LLMs         | credits-based; text only                                                                                          | Sonnet 5 for drafts (≈2–6 k tokens each), Haiku 4.5 for summaries; per-installation daily cap in KVS **[call]** |
| Rovo action data   | 5 MB                                                                                                              | summaries only                                                                                                  |
| rovo:mcp           | ≤ 50 tools                                                                                                        | 6                                                                                                               |
| Jira/JSM REST      | product rate limits apply                                                                                         | batch and cache; backoff on 429                                                                                 |

---

## 17. Failure modes and degraded behaviour

| Failure                                              | Behaviour                                                                                                    |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Teamwork Graph API unavailable or scopes not granted | Context marked degraded; REST sources only; banner in UI and agent answers; `QUERY_NOT_FOUND` retried        |
| JSM Affected Services API (beta) changes             | Adapter isolated; fallback to Assets `Service` objects and a manual services picker                          |
| Assets not available (Standard plan)                 | Service criticality and data tags from Jira labels/components; contracts manual                              |
| Forge LLMs unavailable or rate-limited               | Drafting and proposals paused with banner; deterministic checklist and clocks continue; retries with backoff |
| Workflow validator (preview) unavailable             | Soft guard only: the panel warns when an incident in a Done status still has open obligations (ADR-40)       |
| Validator cannot read Clockwork data, or takes > 5 s | Fails open: the transition goes through and `guard.failed_open` is logged with the error (ADR-40)            |
| Portfolio period holds more than 500 incidents       | The newest 500 are counted; the page says the report was cut and suggests a shorter period (ADR-40)          |
| Scheduled tick skipped                               | Next tick catches up; escalations computed from thresholds crossed, not from "now == threshold"              |
| Duplicate consumer invocation                        | `requestId` idempotency in KVS                                                                               |
| Clock rule edited mid-incident                       | Existing obligations keep their `regime_version`; new version applies to new incidents; UI shows version     |
| Confluence unavailable                               | Record update retried; evidence remains in SQL (source of truth)                                             |

---

## 17a. Judging environment assumptions

Judges install from the Forge sharing link onto a site Clockwork has never seen. Consequences for the architecture: the install trigger must provision fields, roles defaults and the Confluence space without admin intervention beyond adding fields to screens; the seed must create real JSM organisations, Assets objects where Assets exists (else Clockwork's own service records), Confluence pages and two past incidents; the Teamwork Graph adapter must degrade silently (banner only) because the API is preview, the installing admin may withhold any graph scope, and a fresh site holds only the graph data the seed creates; Rovo features require Rovo on the judge's site, so every agent capability also exists as a UI surface; nothing is licence-gated (ADR-11). The builder's own site (JSM Premium, Rovo, Confluence, org admin, every Teamwork Graph scope granted) is used for the video.

## 18. Observability

- Structured logs (`level, component, issueKey, requestId, durationMs, outcome`) with no PII; Forge developer console metrics and alerts on consumer failure rate and tick duration.
- Admin Health page: last tick time, queue stats (`getJob().getStats()` for recent jobs), migration status, rule library versions, TWG access status, LLM availability (last successful call).
- Error taxonomy: `ConfigError`, `PermissionError`, `UpstreamUnavailable`, `RateLimited`, `RuleError`, `IntegrityError` (chain mismatch) with user-facing messages mapped in the UI.

---

## 19. Testing strategy

- **Rule engine golden tests**: one table per regime with anchors, calendars and expected due instants, including DST and month-end cases; 100% branch coverage on `domain/`.
- **Property tests**: hash chain (any reordering or edit breaks verification), state derivation monotonicity.
- **Contract tests**: adapters against recorded JSON fixtures of Jira/JSM/Assets/Confluence/TWG responses; schema validation of every rule and template file in CI.
- **LLM tests**: prompt snapshot tests with a fake LLM adapter asserting that fields without sources are rejected and that schemas are enforced; a small live smoke test against Forge LLMs in staging.
- **End-to-end**: a scripted run of Journey A on the staging site with the demo seed, asserting evidence events and clock due times; executed before each deploy.
- **Accessibility**: axe checks on each UI package in CI; manual keyboard walkthrough per release.
- **Tooling**: TypeScript strict, vitest, eslint, Playwright with axe, `forge lint`, all behind `npm run verify`. GitHub Actions runs a lighter gate, `npm run verify:ci` (unit tests without the coverage report, and a Playwright smoke run of every screen at 360 px light and 1440 px dark); the full matrix and coverage thresholds run locally in `npm run verify`, the definition-of-done gate. CI runs on every push and pull request, and runs `forge lint` once `FORGE_EMAIL` and `FORGE_API_TOKEN` repository secrets exist; a `forge deploy -e staging` job on main is added once a staging environment exists, with manual promotion to production.

---

## 20. Architecture decision records

- **ADR-1 Teamwork Graph via API, not connector.** Atlassian's overview states an app can use one path at a time. Clockwork consumes relationships; it does not own external data. Consequence: per-object-type `read:graph:*` scopes, org-admin install, curated fields or persisted Cypher (no ad-hoc Cypher), REST fallbacks mandatory. No allowlisting: the API has been open to every Forge app since it entered preview on 15 Oct 2026 (confirmed by Atlassian support, ECOHELP-179580).
- **ADR-2 Forge SQL as system of record; KVS for config and idempotency keys.** Relational queries (obligations across incidents, joins to drafts and approvals) and transactional chain appends need SQL; KVS is faster for small config.
- **ADR-3 Zero egress in v1.** Buyers in regulated sectors approve "Runs on Atlassian" apps faster; regulator portals have inconsistent APIs; exports plus manual submission record are sufficient and auditable.
- **ADR-4 Deterministic engine with the LLM confined to drafting and explaining.** Legal deadlines must be reproducible and testable; model output is advisory and hash-bound at approval.
- **ADR-5 Custom UI with Atlassian Design System and AG Grid for dense tables.** UI Kit cannot express countdown boards, graph canvases and diff views; ADS keeps it native; AG Grid Community is MIT-licensed. The AG Grid part is superseded by ADR-28.
- **ADR-6 PDF generation with `pdf-lib` inside Forge.** Pure JavaScript, no native binaries, works within memory limits for documents of a few pages.
- **ADR-7 Draft exports and evidence packs stored as attachments on the restricted Confluence Regulatory Record, not as SQL rows and not on the Jira issue.** Row size limit is 6 MiB and packs can exceed it; the Confluence space is restricted to mapped roles, whereas a Jira attachment would be visible to every responder.
- **ADR-8 Preview features (workflow validator, TWG API, rovo:skill) are enhancements, never the only path.** Each has a documented degraded mode.
- **ADR-9 Model selection.** `claude-sonnet-5` for drafting and proposals (quality), `claude-haiku-4-5-20251001` for summaries; both without `temperature`/`top_p`; model ids are config, not code, because retirement dates are published.
- **ADR-10 Roles mapped from Jira project roles and groups.** Avoids a parallel user directory and keeps admin in Jira.
- **ADR-11 Licensing disabled in the hackathon build; free Marketplace listing first.** Judges install from a sharing link with no licence; gating anything would fail judging. Paid tiers come in a later major version. Amended 1 Nov 2026 (ADR-36): the Confluence record makes Clockwork a multi-app (Jira and Confluence) Forge app, and such apps can only be listed as paid, so the first listing is a paid one; licensing stays disabled for judging.
- **ADR-12 Multiple legal entities per profile, all evaluated per incident by default.** The demo and real groups span entities; the Confirm modal lets the decider narrow the set, and counterparts resolve per entity.
- **ADR-13 Drills run server-side on a virtual clock via chained async events.** As built: ADR-39. Real escalations, drafts and evidence events make the drill a faithful rehearsal and a safe live demo; a client-side simulation is the fallback if time runs short.
- **ADR-14 Soft clocks and the `manual` regime.** Obligations without a statutory period and ad-hoc obligations are modelled explicitly rather than forced into hard deadlines.
- **ADR-15 Backend in `src/` with Forge's default packager.** The default packager (Webpack + ts-loader, using the root `tsconfig.json`) resolves handlers from `src/` and type-checks the build; manual packaging (`bundler: manual@2026`) is a preview feature that skips those checks (ADR-8). Workspace packages are consumed as TypeScript source; Milestone 0 confirmed the packager bundles them. Consequence: the root `tsconfig.json` must allow emit, so type-checking passes `--noEmit` on the command line.
- **ADR-16 React 18 and Compiled 1.x, matched to Atlaskit.** Every top-level `@atlaskit/*` package accepts React 19, but their shared dependencies `@atlaskit/portal` and `@atlaskit/analytics-next` (used by buttons, tooltips and modals) still declare React 18 only, and Atlaskit ships on `@compiled/react` 1.x. The app pins React 18.3.1 through npm `overrides` (one copy in the tree) and uses `@compiled/vite-plugin` 1.1.6 with the `@atlaskit/tokens` Babel plugin so `cssMap` can use `token()`. Revisit when Atlaskit's peers accept React 19.
- **ADR-17 Clocks run before the decision; backstop clocks lapse.** A clock whose anchor is known counts down while the obligation awaits its decision, and an undecided obligation can go overdue. A DORA-style backstop governs only if the decision comes before it elapses (CDR (EU) 2025/301 Art. 5(2)). Hiding the running time until someone decides would be the most dangerous thing the board could do.
- **ADR-18 Built-in regimes ship as JSON in `rules/`, bundled with the app version and validated at build and load.** Rule updates are app releases (PRODUCT F1); the SQL `regime` table for edited or custom regimes arrives with F1. As built (F1.3): the Regime Library shows the built-in rules read-only (`v1.regimes.list`, and `v2.regimes.get`, which since ADR-42 sends the rule document as JSON text the page reads with its own schema, rendered in words from the same documents the engine evaluates); the `regime` table waits for custom regimes, which need a golden-test harness of their own before they may start legal deadlines. Obligations still record `regime_id` and `regime_version`.
- **ADR-19 Closed-day relief is reported beside the strict deadline, never instead of it.** Relief is permissive ("may submit by noon of the next working day") and excluded for some entities, so the board counts down to the strict instant and shows the latest permitted instant with its citation. That is conservative for every entity.
- **ADR-20 The evidence log is the record.** Forge SQL has no transactions, so a legal action and its evidence event could not be written atomically to separate tables. Each legal action is instead one append to the hash-chained `evidence_event` table, whose payload is the change, and an incident's records are a fold over its events. Writing the record and its evidence can never half-succeed, the record cannot drift from the evidence, and the chain is tamper-evident from the first write. Cost: cross-incident queries read events and evaluate them, and projection tables are added if S9 and S10 need them. Chosen by the user on 30 Oct 2026 over ordered writes with a repair job and over KVS transactions.
- **ADR-21 An extension belongs to the clock it extended.** An extension records the governing clock's id and applies only while that clock governs. A later decision that makes another clock govern (classification after the DORA 24 h backstop, a reclassification) is never silently extended to the old date. Provisional deadlines, those still awaiting their decision, cannot be extended at all.
- **ADR-22 A submission carries the time the person states.** A submission is a legal anchor: it decides whether a deadline was met and starts the clocks that wait on it (DORA's intermediate and final reports). The notice is filed in the regulator's portal first and recorded in Clockwork after, so the server's time of recording would show a deadline met at 05:40 as missed if it was recorded at 05:50. `v1.obligations.recordSubmission` therefore takes `submittedAt` from the caller, defaulting to now in the UI. The server refuses a time more than two minutes after its own clock (less is device skew, recorded as the server's time) or before its floor, and stores its own `recordedAt` and the recorder beside it; both appear in the evidence. The floor is the report it follows for a submission-anchored clock, else incident awareness: a decision or a hand-added obligation is often entered after the notice went out, so its anchor is no floor (`earliestSubmission` in `@clockwork/shared/clock`, used by server and form alike). Times are stored in one form (`.000Z`). This is the one exception to "a client never supplies a legal anchor" (docs/standards/api.md). Only the Compliance Owner, or the DPO for data-risk regimes, may record one; one submission per obligation, amendments come with the Composer. Chosen by the user on 30 Oct 2026 over server time only.
- **ADR-23 A reclassification is reported, and a re-upgrade restarts the chain with a corrected notification (decided 30 Oct 2026, not yet built).** One incident has one reporting life-cycle under one reference, kept unchanged from the initial notification to the final report (ESA DORA operational instructions, 16 Sep 2026, items 5 and 6: corrections are new versions of the latest report, and changing the reference double-counts the incident).
  - **Downgrade after a filing.** Downgrading a filed incident to non-major is itself a report to the regulator. ITS (EU) 2025/302 Art. 5: allowed only where it "at no time fulfilled the classification criteria"; the ESAs expect it to be an exception, filed with "Type of report" (field 1.1) and reasons in "Other information" (field 2.10). Clockwork will add a "Reclassification notice" obligation. No statute sets its deadline, so it runs as a soft clock with a 24 h target, configurable per regime.
  - **Re-upgrade after such a downgrade.** Neither keeping the old chain nor starting a new incident is right. The first makes the intermediate report instantly overdue for a period in which nothing was owed. The second double-counts the incident. Instead, the new qualifying decision creates an "Initial notification (corrected)" obligation, due 4 h after that decision. That is the time CDR (EU) 2025/301 Art. 5(2) gives a classification made late, applied here by analogy and labelled as Clockwork's conservative reading. It is filed as a new version under the same reference, and the dependent reports anchor on it. The earlier filing stays in the record and the evidence.
  - **Scope.** It applies to any regime whose later reports anchor on a submission (DORA; NIS2's notification and final report), as a regime-level rule, so a regime can override it.

- **ADR-24 Clockwork's impact catalogue is the system of record for impact attributes, on every plan.** As built (F1.2, ADR-33): the catalogue moved into the settings log and is edited one item at a time on the global page's Services and customers subpage; each version holds the whole document (a 50 KB catalogue edited 1000 times is 50 MB). The original decision follows. JSM Free has no services after 31 Jul 2026; services now live in Assets, which is Standard and above and reachable from Forge only `asUser()`; organisation properties are API-only and invisible in JSM. So services (criticality, data categories, providing entities, customers), customers (country, linked JSM organisation) and contract notice clauses live in one versioned JSON document in Forge SQL (`impact_catalogue`), validated by the zod schema in `@clockwork/shared/impact`. One row makes every edit a single statement without transactions; writes are compare-and-set on `version`. JSM organisations remain the identity of customers. Native services and Assets join later as sources mapped to catalogue entries. The catalogue editor ships with the F1 Entity Profile editor; the demo seed fills it until then. Decided 30 Oct 2026 (F3 design D1, D2).
- **ADR-25 An incident's affected services are evidence.** Who said which services were affected, and when, matters to a supervisor later, so each change is an `impact.services_set` event on the incident's chain, holding the full set with each service's name at that moment and a reason whenever one is removed. It goes through the same idempotent append as legal actions, but it is not one: anyone with Jira's _Edit issues_ permission may record it (capability `impact.edit`, DESIGN.md §4 "Enter facts"). The engine ignores it. Decided 30 Oct 2026 (F3 design D3, D4).

- **ADR-26 No Forge LLM calls while they need a payment method; the classification assessment is deterministic.** Forge LLMs (GA 29 Jul 2026) have no free allowance: every token is billed to the app developer in every environment, development included, and a payment method is required. The project runs on free plans only, so PRODUCT F2's LLM proposals are replaced by a deterministic assessment from the law's own tests, each with its citation; its "why" is the tests themselves, so it cannot invent a reason. LLM proposals remain a flag-gated enhancement for when billing is acceptable, with ADR-8's degraded mode being today's product. The same constraint applies to F5's drafting and is to be decided there. Decided 30 Oct 2026 (F2 design §2).
- **ADR-27 A decision binds to the facts it was made on.** `v1.decisions.record` takes the facts hash the person saw; the server refuses the decision if the facts changed since ("Review them and confirm again"). The hash covers every fact reviewed with its source, with time-derived values (duration so far) replaced by the awareness instant they count from, so time passing never refuses. The decision event stores every fact reviewed with its value, bound and source, the awareness instant, their hash, the rule version, the checklist's assessment per entity, and whether the person reviewed the facts (a decision recorded from the Clocks tab, without the Classify tab, is stored as not reviewed). Anyone can recompute the hash from the stored basis, so "on what facts, under which rule?" is answered and verified from the evidence itself. Stored fact paths are plain text, so a fact renamed later never makes an incident's events unreadable. Decided 30 Oct 2026 (F2 design D10, D16).
- **ADR-28 Dense tables use Atlaskit's DynamicTable, not AG Grid.** DESIGN S10 chose AG Grid to group the Obligations wall by state and regime, but row grouping is an AG Grid Enterprise feature that needs a paid licence (free plans only), and Community cannot group. `DataTable` in `ui-shared` wraps `DynamicTable` (native Jira look, accessible headers, pagination) from `xs` up and renders the same columns as stacked cards below it. Grouping becomes saved views and board order. It also keeps a grid library's weight out of the pages' bundle. Decided 31 Oct 2026 (F4.4 design D1, D2).
- **ADR-29 Notices are drafted deterministically.** Forge LLMs bill the developer per token with no free allowance, and Codegeist offers no credits (checked 31 Oct 2026), so the user chose deterministic drafting. A template field is filled from a named draft source, a per-report value, the checklist's tests met or a mapping, or left to a person with the law's wording, guidance and the facts to look at; nothing is invented. The template schema reserves no LLM fill kind today: adding one later is a schema change behind a flag, without redoing anything. Decided by the user on 31 Oct 2026 (F5 design D1).
- **ADR-30 A notice is exported as a download from the Drafts tab, recorded as evidence; nothing is stored.** Forge Custom UI iframes allow downloads a click starts (spike of 31 Oct 2026), so a person with a draft role takes the PDF or JSON straight from the panel, built on the server from a saved version and logged as `draft.exported`. No copy is stored in SQL or attached to the Jira issue, so ADR-7's concerns (row size, responders seeing drafts) do not arise; ADR-7 now covers what the Confluence record (F7) keeps. A product call made under the user's standing instruction to choose the best customer experience (F5.2 design, E1). The file states the content hash of the saved version, before masking: it identifies the text in the evidence log, not the bytes of the file. A version saved on an earlier edition of the form is not exported; saving it again (Refill) puts it on the current edition, because the file's labels, choices and required fields come from the template. Licences: `pdf-lib` is MIT; its dependencies `pako` ("MIT AND Zlib") and `tslib` (0BSD) are permissive licences outside the standard list, accepted here because they are as permissive as MIT. `pdf-lib` has had no release since 2021; it stays behind `NoticeRendererPort`, so another renderer can replace it without touching the domain or the service.

- **ADR-31 Approvals bind to a saved version; four-eyes is always on; filing without approval is recorded, never refused.** An approval is a `draft.approved` event naming the version and its content hash, so a newer save leaves it in the record but no longer applying, and a text reverted to an approved one is not silently approved again. No author of the text may approve it, and two required roles take two people; an author is anyone who saved a version since the last fully approved one, so a later save by someone else (even a masking click) never turns the writer into the approver; there is no setting to turn this off, because a switch to skip four-eyes is a switch someone uses at 03:00. The gate sits at filing: a submission whose filed version lacks a required approval, or that names no version, must carry the reason, stored with the missing roles and shown on the board, in the evidence and in exports. Refusing would not stop the notice reaching the regulator; it would only make the record wrong and the deadline look missed (ADR-22). Exports are not gated, since reviewers often need the PDF to review; the file states the version's approvals. Requiring the reason tightens `v1.obligations.recordSubmission` within v1: a request without one that was accepted before is now refused. Only the issue panel calls it today (no Rovo or MCP surface yet), so this was done deliberately rather than as a `v2`. Product calls made under the user's standing instruction (F6 design A1, A3, A5, A6), 31 Oct 2026.
- **ADR-32 Atlaskit's feature-gate client is replaced by a stub that answers every gate off.** Atlaskit packages (`platform-feature-flags`, `react-compiler-gating`, `react-ufo`, `tmp-editor-statsig`) import `@atlaskit/feature-gate-js-client/feature-gates`, a Statsig client of about 29 KiB gzip with `@statsig/*`, and call `checkGate`, `initializeCompleted`, `getExperimentValue` and `getExperiment`. Nothing initialises the client inside a Forge iframe; uninitialised it answers every gate `false`, is never initialised, returns an experiment parameter's default and an empty config. `config/featureGates.ts` resolves that entry to a module answering the same, in both UI builds and in UI tests for modules Vite transforms (Atlaskit's CommonJS builds, which tests load through Node, reach the real client, which answers the same and logs one warning), and a tooling test scans every Atlaskit module importing it and fails on a method the stub lacks. The package root is not stubbed: nothing imports it today, and if something does the bundle budget shows it. Panel 248.0 → 219.3 KiB, pages 211.6 → 182.9 KiB; the budgets drop to 240 and 200 KiB. Revisit if Atlaskit ever needs flags initialised inside an app iframe. Decided 31 Oct 2026 (F6.2 design §0).

- **ADR-33 Roles are mapped per role, with the bootstrap kept for roles nothing is mapped to; site-wide settings are a hash-chained log.** Each Clockwork role (Compliance Owner, Legal Approver, DPO, Account Owner) maps to up to 10 Jira groups and project roles (ADR-10). A role with nothing mapped stays with project administrators for Compliance, Legal and DPO (design D6), so mapping Legal alone never leaves a team without anyone to decide; the Account Owner has no stand-in. Project-role membership needs _Administer projects_, so it is read as the app and only for the roles the mapping names; a spike on 31 Oct 2026 confirmed the app reads `GET /rest/api/3/project/{key}/role/{id}` with `read:jira-work`. Site-wide edits (the Entity Profile) count only group grants, since a project role is held per project. Every change to the profile or the mapping is one append to `setting_event` at the next version, hash-chained with who, when and an optional reason: Forge SQL has no transactions, so a separate audit row could half-succeed (ADR-20), and supervisors ask who changed an entity's regulators and when. A profile edit is reviewed before it is saved, with its effect on the obligations of the open incidents the editor can open; removing an obligation that carries a decision, draft or submission needs a reason, which the log keeps. Product calls made under the user's standing instruction to choose the best customer experience (F1.1 design P2–P7). Decided 31 Oct 2026.

- **ADR-34 Each surface ships one stylesheet, sorted after the build.** Atlaskit and Clockwork style with Compiled's atomic classes. With CSS split per chunk, a class two modules use appears in each chunk's CSS, and a chunk loaded later redefines it after media queries loaded earlier: in real Jira a table's base `display:none` overrode its wider-screen rule once a form's chunk loaded, hiding the table at every width (F1.2), and the entity cards lost their columns (F1.1). Vite now emits one CSS file per surface (`cssCodeSplit: false`, `config/vite.ui.ts`) and `config/sortCss.ts` sorts it once written, base rules before at-rules, as Compiled sorts its own; the Compiled plugin's own sort runs before Vite writes the asset. All CSS loads up front (about 100 KB raw); the JavaScript budget is unchanged. A preview scenario opens and closes a form and expects the table back. Limits: Clockwork's own `cssMap` styles are injected by Compiled at runtime, after the sorted sheet, so a base rule of ours that shares an atomic class with one Atlaskit refines by width (`display: none`) would win again; a tooling test forbids `display: 'none'` in our sources. The dev server (`vite`, `npm run preview`) does not run the sort, so the old order can still show there; Playwright tests a build. The stylesheet is not in the JavaScript budget. Decided 1 Nov 2026.

---

- **ADR-35 The Evidence tab withholds notice text and verifies on the server; the evidence pack is a download recorded once built.** DESIGN S8 asked the browser to recompute the chain, but an Executive reads drafts "summary only" and an Auditor filed versions only (DESIGN §4), so the tab shows a saved notice's form, counts and content hash, never its values, and the browser cannot recompute those hashes. `v1.evidence.verify` recomputes every stored hash on the server instead; offline verification is the pack's job (`evidence-log.json` with the field names as hashed, and `VERIFY.txt`). The pack follows ADR-30: built on the server, downloaded, nothing stored; it is recorded after it is built, so a refused pack never reads as taken. Accepted trade-off: the pack's `evidence-log.json` holds every event exactly as hashed, every saved notice version included, so an Executive, an Auditor or a DPO who exports it reads drafts DESIGN §4 shows them only in summary in the panel; offline verification needs the payloads, and the export is itself recorded evidence (decided 1 Nov 2026 after review). `VERIFY.txt` states the canonical JSON exactly and ships a reference Python check. Executive and Auditor became mappable roles, which widened the role enum in the outputs of `setup.get`, `roles.get` and `roles.save`; under docs/standards/api.md that is a breaking change, so those three moved to `v2.*`, and v1 went in the same change because the admin page was its only caller. `fflate` (MIT, no dependencies) writes the ZIP. Product calls made under the user's standing instruction to choose the best customer experience (F7 design V1–V8, P1–P6).

- **ADR-36 Clockwork is a Jira and Confluence app; the Regulatory Record is kept by an async consumer, as the app.** An app installed in Jira alone cannot call Confluence: `app.compatibility` declares Jira required and Confluence optional, and each site connects Confluence when installing (`forge install --product confluence` in development). Atlassian states that this cannot be undone and that multi-app apps can only be listed as paid (guide of 30 Oct 2026); the user chose it on 1 Nov 2026 knowing both, amending ADR-11. The record is written by the `regulatory-record` consumer as the app, never by a resolver, so a slow Confluence never slows an action; it is bookkeeping over the evidence log (ADR-20), found again by space key and page title if `record_state` is lost. The space is created by Clockwork with role assignments for the groups mapped to the evidence roles only; with none mapped, it is readable by Clockwork alone until a Jira admin uses "Give me access" or maps groups. Async events 2.x consumers are plain functions (`function:` in the manifest); a resolver-style consumer made every push fail with 400. Accepted for v1 (review of 1 Nov 2026): one site-wide space, so the groups mapped to the evidence roles read every incident's page, including incidents in projects they cannot browse in Jira; DESIGN §4's "never … an incident they cannot open in Jira" holds for Clockwork's own surfaces, and per-page restrictions by project are a follow-up before the Marketplace listing. Until then, an incident under a Jira issue security level gets no Confluence record at all (its evidence and pack stay in Jira; the tab says why); a page written before the level was set is moved to the space's trash, attachments included, at the incident's next sync (its next evidence event or "Update now"; nothing watches the Jira field itself), which needs `delete:page:confluence`. Product calls made under the user's standing instruction (F7 design C1–C9).

- **ADR-37 The Rovo agent and the MCP tools read through the panel's services, as the user, and change nothing.** F8 and F9 are built as seven `GET` actions over the services the incident panel and the Obligations wall already use (both build them with `composition/coreServices.ts`), so an answer cannot disagree with the UI or reveal what the user's role would not see there. Product calls, each made for the better customer experience under the user's standing instruction: (1) `cw-draft-notification` and `cw-evidence-pack` are `GET`, not `CREATE`/`TRIGGER` as §14 planned: drafting is deterministic (ADR-29), so the action returns Clockwork's prefill with each field's source and saves nothing, and the evidence action verifies and points to the Evidence tab, which records the download; this also lets an agent run by an automation call them, which Rovo allows only for `GET`. (2) An obligation id carries its incident (`INC-412/<obligation key>`), and a notice may also be named by kind and regime; an ambiguous one is refused with each candidate's id rather than guessed. (3) An omitted incident key means the issue in view, except for the obligations list, where it means every incident the user can see. (4) Inputs a model sends empty or in lower case are normalised (`inc-412 ` is `INC-412`), and unknown inputs are refused. (5) The incident key comes from the payload, so the scope reads the issue as the user before anything uses it, then the panel's role policy authorizes (api.md step 4). (6) Times are in the user's Jira time zone (`GET /myself`; when the user keeps the site's default, `serverInfo.serverTimeZone`, which needs no admin right, unlike the `jira.default.timezone` property; UTC with a note when Jira gives neither) with UTC, plus the regulator's zone; links use `serverInfo.baseUrl`; no new scope. (7) "What changed" compares with the filed version of the notice, else with the filed version of the notice it follows (initial → intermediate → final), and shows that earlier text only to someone who may draft it. (8) Answers carry state codes and the policy's role names; the prompt and the skill explain the codes, so no state label is copied from `ui-shared`. (9) A failed asUser call from an MCP client for want of consent is reported as its own code, `CONSENT_REQUIRED`, whose message says how to grant it; Clockwork never falls back to its app identity. (10) No new screen: every answer points to the tab where the person acts (§17a). Agent answers stay under 5 MB (Forge's action limit) by summarising: at most 50 incidents and 200 obligations (overdue and due-soon ones kept first, what was left out counted), field values cut at 2,000 characters. Function keys are short (`agent-*`) because Forge allows 23 characters. `app.rovo` is declared since the Forge CLI 16 upgrade (required from 5 Jan 2027; CLI 15.0's lint rejected it).
- **ADR-38 The Northwind demo is a job on the `seed` queue, run as the app, and its past is visibly demo data.** A Jira admin loads the demo from the Setup page; the admin resolver checks Administer Jira (`settings.manage`), saves the job in `seed_job` (v007, one row written compare-and-set on its version) and queues its first step. The `cw-seed-consumer` (`handlers/seed.ts`, function `seed`, 300 s) runs one step per event, one at a time (`concurrency {key: 'seed', limit: 1}`): entity profile, catalogue, JSM organisations, roles, the live incident, two past incidents, the Confluence record. A delivery for another run or for a step that is not next does nothing, so redeliveries are harmless; an outage or rate limit is rethrown for the platform to deliver again; anything else fails the step with a reason, and "Resume" carries on from it (a job silent for 20 minutes reads as stalled and can be resumed too). The seed and job stores run the migrations once per process before first use, so v007 never waits for the hourly trigger. Product calls, each made under the user's standing instruction:
  - **As the app, not the admin.** Async consumers have no user (`asUser` is unavailable there); offline impersonation would turn every scope into a map with `allowImpersonation`, a manifest-wide change for one feature. Every write the consumer makes is behind the Administer Jira check made when the job was started, and listed in §15. The demo's issues therefore show Clockwork as their reporter, and every evidence event on them is recorded by the app's account (`GET /rest/api/3/myself` as the app), never in a person's name.
  - **Honest past.** Each demo incident's chain opens with a `demo_marked` change (`demo.marked`: story, role, who asked, when), which is tamper-evident where a label is not. The Evidence tab shows a demo banner from it; the PDF and the Confluence page carry a "DEMO DATA" banner and every footer starts "Demo data, not a legal record." Summaries start "[Demo] ", the description's first paragraph says it is fictional, every rationale and note the demo writes starts "Demo data", and every event carries the time the demo ran: nothing is backdated, and the mark says so.
  - **The past is played through the real engine.** The past incidents are decided and filed one change at a time from `rules/demo/northwind-incidents.json` (`nextHistoryChange`, pure, in `domain/seed/`): the major one is a DORA major incident with its initial, intermediate and final reports recorded (unapproved, with a demo reason), every other regime decided not notifiable; the minor one is decided not notifiable everywhere. Decision bases are the demo's own facts, recorded as not reviewed: no person reviewed them (review finding, fixed). Each change is keyed by the chain position it follows (`seed-` + a hash of issue id and sequence), so a retried step finds what it did. Both are then moved to a done status (at most four transitions, giving resolution Done when the screen asks), and played again so clocks that start at resolution are filed too.
  - **The live incident** (Journey A, DORA payments outage) gets only the mark, its affected services (auth-gateway, card-vault) and Acme in its Organizations field; awareness is its creation time. Every decision is left to the person.
  - **Roles for a one-person site.** Account Owner, Executive and Auditor, which have no project-admin stand-in, are mapped to the project role "Administrators" when nothing is mapped to them; Compliance, Legal and DPO keep the project-admin bootstrap. The record step makes the admin an admin of the Regulatory Records space. The page says four-eyes approval needs a second person.
  - **Never over a site's own data.** Starting refuses a site with its own entity profile or catalogue, and the steps check again. The seed view says so up front (`ownData: 'profile' | 'catalogue'`, an optional field added to `v1.seed.get`'s answer), so the Setup page's demo card shows the reason in place of the project choice and the start button before any click, rather than an enabled button that is refused afterwards (product call of 5 Dec 2026: a disabled button would hide the reason in a tooltip that touch and keyboard users miss). The refusal and the notice share one message (`SEED_OWN_DATA_MESSAGES` in `shared`).
  - **It owns only what it noted.** A label is no proof of anything: anyone who can edit an issue can add `clockwork-demo` and copy a demo summary. So the job owns an issue only by its id. Before it asks Jira for an incident it saves an intent in `seed_job` (the role and a new random nonce), and keeps every intent it ever saved; the create call itself stamps the `clockwork.demo` issue property (`{ seedRunId, story, role, nonce }`, the `properties` of `POST /rest/api/3/issue`, so the issue never exists unstamped); and the job notes the new issue's id, and its nonce, the moment Jira answers, before any evidence is written. A step that stopped between the create and the note (including a create whose fields Jira set only in part, so the issue may lack its label) finds its issue again among the project's 50 newest issues **created by the app** (`creator = <app account>`, which no person can forge) as the one whose stamp, read as the app, carries the saved nonce; two such issues are left alone and a new incident is created. A stamp copied onto a person's issue never matches, because a person created it. Decided instead of an indexed `jira:entityProperty` module: the creator search needs no manifest change and cannot be fooled by a copied property, and 50 is far more than one stopped step can leave. Security review findings, fixed before merge; `IncidentCreator.create` gained the optional `properties` input for it, shared with Drill Mode. A create Jira refuses even with only the required fields fails the step with `required_field` and Jira's own words (the field names), shown on the Setup page. A resumed seed stays in the project whose incidents it already created, whatever project the new request names. If queueing the next step fails, that step is marked failed at once, so Resume works without waiting 20 minutes for the job to read as stalled.
  - **Removing it** deletes only the issues the job noted, plus any issue the app created for an intent the job never noted (found as above), and only while each still carries the stamp with its nonce, has no sub-tasks, has no change or comment by anyone but an app in its history (`GET …/changelog`, paged; an entry with no author counts as people), and has no evidence event recorded by anyone but the app (a decision, approval or submission a person recorded in Clockwork). Anything else means people have worked on it: it stays in Jira and the page says so. The delete never passes `deleteSubtasks`, so Jira refuses an issue that gained sub-tasks meanwhile, and that one stays too. Removing also moves their record pages to the Confluence trash and deletes the organisations the demo created (never one that existed before), except one that now has users, is linked to another service desk, or is named on requests other than the demo's (`GET /rest/servicedeskapi/organization/{id}/user`, each other desk's organisations, JQL `organizations = "<name>"`); those stay and the page says so. The organisations step saves the names it is about to create before it creates any, and their ids before it links them, so a stop at any point leaves nothing it made unlisted. The catalogue is emptied, and the role mapping put back, only if their stored version is still the one the demo saved (`catalogueVersion`, `rolesVersion`); someone saving either since, even with the demo's ids, makes it theirs. It keeps the entity profile: it is a hash-chained history that incidents' evidence may refer to. The evidence rows of deleted incidents stay in SQL, marked as demo data, because the log is append-only. Because it deletes issues, removing is confirmed in a Forge modal (`medium`, the Setup page's own resource with a `v1` `setupModalContextSchema`) that lists what will be removed and what is kept (DESIGN.md §7; coordinator's product call).
  - **The incident project.** The Setup page lists the JSM projects with an `Incident` or `[System] Incident` work type, as the admin. With none, the admin can create one there (`v1.setup.createIncidentProject`: `POST /rest/api/3/project` as the admin, an IT service management template, the admin as lead; Administer Jira and `manage:jira-configuration`), or create it in Jira and check again. Sites differ in the templates they offer: a fresh site answered 400 "The project template specified does not exist" for `com.atlassian.servicedesk:simplified-it-service-management` and created the project, with `[System] Incident`, from `…-operations`. So the adapter tries `…-operations`, then the plain key, then `…-basic` (all three in Jira's OpenAPI enum), moving on only when a 400 says the template does not exist and names no field; a key or name error, any other refusal or a server error ends the attempt, because the POST is not idempotent.
  - **Rovo** cannot be detected from inside Jira (Forge offers no API for it), so its Setup item informs, with no ready or missing mark.
  - **Notices from a demo incident are marked.** The incident reader says whether the chain opens with `demo_marked`; a notice exported from such an incident (Drafts export and the evidence pack) carries "DEMO DATA — not a real filing" as a `demo` field in its JSON, and at the top of its PDF and in every page's footer.
  - **One demo-catalogue module.** `services/impact/demoCatalogue.ts` holds `isDemoCatalogue` and `linkOrganizations`; the seed's organisations step and the issue panel's older "load demo catalogue" path both use it (kept, not removed: a site with the catalogue but no demo job still uses that path).
- **ADR-39 Drills run on the incident's own chain, on a virtual clock, driven by a self-chaining beat on the `drill` queue.** Supersedes ADR-13's sketch (F10). A drill is a real Jira incident in a project the person picks, created **as the user** through the `IncidentCreator` port (`src/ports/incidentCreator.ts`), with the summary prefix `DRILL · ` and the label `clockwork-drill`. Its start (`drill_started`: id, scenario, compression, `startedAt` = the issue's Created time, `stopsBy`) and its end (`drill_ended`: reason, real time, by whom) are changes on the incident's evidence chain, so the board, the wall, the tick, comments, drafts, exports and the evidence pack all read the same `records.drill` and the same virtual time (`incidentNow(records, realNow)`); a real incident has no `drill` record, so nothing about it changes, which the board, wall, classify, draft, request, evidence and record tests assert side by side. The `drill` SQL table (v008) is only the register for listing, reports and the beat. Product calls, made under the user's standing instruction:
  - **Who runs drills.** Capability `drill.run`: Jira admins and Compliance Owners of the chosen project, checked on the server per project. Anyone who can open the drill's incident follows it on the Drills page. "End drill" lives on the Drills page, beside the report.
  - **Speed and length.** 15×, 60× (default), 240× or 720×; a drill stops at the latest 1.5 real hours after it starts (`time_limit`), or when every obligation is closed (`completed`), or when ended by a person (`ended`). Its clocks then stand still.
  - **Scenarios.** Three (DORA payments outage; ransomware at a hospital group in the US and EU; SEC materiality at a US-listed company), each recording its facts at the start (validated by the real fact vocabulary against the profile) and the affected services that exist in the catalogue. The person picks one legal entity or "All legal entities".
  - **Marking.** DRILL on the panel (a banner with the scenario and speed), the wall (a lozenge), escalation and approval comments (`DRILL: ` prefix), notice exports (`drill: true`), the evidence pack and the report. The wall leaves drills out of every view unless its "Drills" toggle is on, and then shows only drills; the project page never shows them.
  - **Virtual everywhere.** Evidence events of a drill carry virtual instants; a submission's allowed clock skew is scaled by the compression; Jira's resolved time is converted to virtual time before it feeds a fact. Panels wrap the platform's clock (`DrillTime` in `ui-shared`), so countdowns and dialogs run on the drill's clock.
  - **No Regulatory Record.** A drill never gets a Confluence page (`syncIncident` answers `drill`).
  - **Report.** Met, filed late, missed (including missed before a downgrade), still open or not required against each virtual deadline; time to classify, time to first notice, approval latency (count, average, longest) and escalations fired. Shown on the Drills page and downloaded as PDF or JSON (`v1.drills.exportReport`), built on the server; nothing is stored beyond the report on the row.
  - **Beat.** Chained with `delayInSeconds`, each beat claimed by compare-and-set so at-least-once delivery runs it once. The next beat comes when the drill's clock next crosses a threshold or deadline, clamped to 1–15 s real: at 720× a fixed 15 s beat would be three virtual hours, so escalations would fire late. The report dates each escalation at its crossing instant, not at the beat that recorded it. A drill that keeps failing to conclude stops chaining 5 minutes past `stopsBy`; the 5-minute tick restarts a drill whose beat went quiet for 2 minutes, at most 12 times, and logs one it gives up on.
  - **One incident per drill, never mistaken for a real one.** Forge SQL has no transactions, so a start can fail between Jira creating the issue and the register knowing it. Jira stamps the issue at creation with the entity property `clockwork.drill` = `{drillId}` (sent in the create payload's `properties`, so there is no window without it). Only the caller holding the start's lease (2 minutes) creates the incident, and records its id at once by compare-and-set; a retry with the same idempotency key, or the watchdog, adopts an issue Jira created but whose answer was lost, by searching the project's `clockwork-drill` issues as the app and reading the stamp (JQL on an entity property would need a `jira:entityProperty` index module; the label narrows enough). The watchdog closes a start whose lease ran out with no incident. Until `drill_started` is on the chain, a stamped incident is not real: the tick, the Confluence record sync, the wall and the project page, and the profile-edit review skip it (`TrackedIncident.drillId`, read from the stamp by `getIssue` and the incident search).
  - **A drill is what the evidence says, never a label** (product call of 5 Dec 2026). Anyone who can edit an issue can add the `clockwork-drill` label, so a label must not let a real incident pass the closing guard, leave the Portfolio, or be called a drill by the agent. Every reader asks one domain helper, `isDrill(records)` in `src/domain/drill/drill.ts`: true only when the incident's own chain holds `drill_started`, which only Drill Mode writes and the chain makes tamper-evident. The closing guard, the Portfolio (whose report load reads `drill.started` and `drill.ended` for this), the agent's answers, the wall and the board all use it or the `drillMark` built from the same record. The label stays only as the search hint the drill code uses to find a lost start's incident; the workflow guard and `getIssue` no longer read labels.
  - **Real views stay real.** The profile-edit review never counts a drill's obligations. The tick's list of recently active incidents leaves drills out, because their events carry virtual instants hours ahead that would take its top slots.
  - **Clock skew.** A device clock off by `s` is off by `s × compression` on the drill's clock, so `DrillTime` corrects it in real time, before compressing, from the board's `generatedAt` (above 2 s; below that the gap is network latency). The report PDF writes times in the zone of the entity the drill exercised.
  - **Rovo.** `drillService.start({scenario, entityId?, compression?, projectKey?}, caller)` is the entry point a Rovo action calls.
- **ADR-40 Portfolio figures are derived on request from the evidence log; the closing guard fails open.** Product calls of 5 Dec 2026, each for the best customer experience:
  - **Cohort.** An incident belongs to the period its awareness instant (the issue's created time, as everywhere) falls in, over [start, end). Rolling presets end now; calendar presets (quarter, year) start at local midnight in the caller's Jira zone, UTC when Jira's zone is unknown. Figures are evaluated now, so an incident from the period that is overdue today counts as overdue now.
  - **Derived, not stored.** `v1.portfolio.get` (`resolver-pages`) finds the incidents by JQL as the user, loads their evidence and runs the same `evaluate()` as the board. No metrics table: a stored figure could drift from the record it summarises, and the record is the evidence (ADR-20). Each figure carries the issue keys behind it. Limit 500 incidents per report, newest kept; the search asks for 501 and counts only incidents inside the period (it searches a day wider on each side for Jira's zone), so `truncated` is exact. Evidence is read with `loadReports`, which selects only the event types a report folds (never `draft.saved`, which holds notice text), 50 incidents per SELECT, so an answer stays far below Forge SQL's 4 MiB limit. Incidents with no events are evaluated too: their provisional clocks run from awareness (ADR-17).
  - **Access.** `portfolio.view` for Compliance, Executive, Auditor and Jira admins. A site-wide grant (a group, or Jira admin) covers every incident the caller can open; a role held only through a project role covers that project's incidents (`scope: 'projects'`). For the latter the projects come first: `GET /rest/api/3/project/search?expand=issueTypes` as the user lists the projects with an incident issue type (`read:jira-work`), the role is checked on each in parallel, and the search names the granted ones (`project in (…)`), so the 500 limit counts only incidents the caller may read. Someone who holds the role nowhere is refused, whatever the period holds; a role holder whose projects had nothing in the period gets an empty report.
  - **Definitions.** Time to classify runs from awareness to the first decision of any regime. The first notification is the earliest filing; its margin is against that obligation's deadline. Deadlines count per notice: the first filing decides on time or late, a deadline missed before a downgrade counts as missed, an unfiled hard deadline past due counts as overdue now (undecided provisional clocks included, ADR-17), and soft targets have no deadline to meet. A regime is triggered when the latest decision for an entity has a notifiable outcome. Approval latency runs from the first request to the earliest version holding every role the rule requires; a notice still owed without one is pending. "Open" means still owed, paused included.
  - **Drills and demo.** Drill incidents, by the `drill_started` event on their chain (`isDrill`, ADR-39), never by the `clockwork-drill` label, are left out and counted in `excluded.drill`; `clockwork-demo` incidents are counted and marked. The labels are defined once in `shared` (`CLOCKWORK_LABELS`).
  - **Export.** CSV and JSON are built in the browser from the report on screen and are not written to any evidence chain: they hold figures the reader already sees and no notice text, and the chains are per-incident legal records. CSV cells starting with `=`, `+`, `-`, `@`, tab or carriage return are prefixed with `'` (spreadsheet formula injection).
  - **The closing guard.** The `jira:workflowValidator` runs as the app and passes for a target status outside the Done category, a drill (by its chain's `drill_started`, never its label: ADR-39), or a site with no profile. Otherwise it evaluates the incident exactly as its board does, events or none, so the guard, the panel's soft guard (`board.closedWithOpen`), the wall and the portfolio never disagree about an incident. Which obligations block is one domain rule, `blocksClosing` (product call of 5 Dec 2026, the coordinator's): only a hard deadline owed now blocks: an obligation awaiting its decision, running, due soon or overdue (a notice awaiting approval or filing is one of these). A report that waits on an earlier one (`not_started`, such as DORA's final report), a soft target, a pause, a filing, a not-required outcome and a deadline missed before a downgrade do not. The refusal names up to five with their state and points to the Clockwork panel. The validator accepts ids as strings or numbers, builds its dependencies on first call inside its own error handling, and gives up after 5 s: any read error, failure or timeout passes the transition and logs `guard.failed_open`, so an outage of Clockwork never stops a team closing incidents. The module reference does not define what Jira does when a function validator throws or times out, so failing open is best effort. The manifest's function key is `validator-obligations`, because forge lint caps function keys at 23 characters.
- **ADR-41 US regimes: NYDFS counts from stated times; HIPAA's annual log counts from the year end; CIRCIA waits for its rule.** NYDFS 500.17(c) counts the extortion-payment notice (24 hours) and explanation (30 days) from the payment, and 500.17(a) its 72 hours from the determination; either may be made hours before anyone records it. Both use ADR-42's stated event time (`trigger.event_time`, the decision's `occurredAt`, bounded by `statedEventTime` as a submission's time is, ADR-22), not a mechanism of their own: an earlier version of this ADR had one (`trigger.event`), removed when ADR-42 landed so one concept has one mechanism. The payment is the decision of its own regime (`us-nydfs-500-17c`), because a new clock anchor would add a value to the board's closed `anchor.event` and derivation enums. The one capability ADR-42 lacked is added to it: `event_time.owes_nothing_until_stated`, for an event that may never happen. Until a decision states it for an entity, the regime owes and asks nothing there (no row, no decision needed), but the board lists it as decidable (`Evaluation.awaitingEvent`), so most NYDFS incidents never show a payment regime waiting for a "no payment" answer. The determination regime asks for its time without that flag, since a covered entity always owes the determination. As ADR-42 reads a stated time, the clocks keep the earliest determination stated, also across a later "not an incident": never later than the law's. HIPAA's annual HHS log (164.408(c)) is `count_from: year_end`, rendered with the existing `set_time_of_day` step plus an optional `fromYearEnd` on the board's clock so "Explain this clock" names it. The business associate's notice (164.410) and the covered entity's notices are scoped by obligation-level `applies_to` on entity facts (sector tags `hipaa_covered_entity`, `hipaa_business_associate`), never by incident facts, so an obligation never appears or disappears as facts are entered. CIRCIA's reporting duties start with CISA's final rule, which was under OMB review and unpublished on 5 Dec 2026 (cisa.gov/circia); it ships as `pending`, upcoming whatever the date, with the proposed 72-hour and 24-hour reports described and no obligations, like the UK FCA/PRA regime before its date. Every surface that shows an upcoming regime's date gains an optional `pending` flag (board, regime list and detail, setup, readiness, impact) and says "Awaiting its final rule" instead. All contract changes are optional fields; no enum gains a value. Readings, each stated in the regime's `reading`: HIPAA discovery is taken as awareness (the earliest it can be, 164.404(a)(2)); 60 calendar days end at the time of day of discovery; NYDFS's 30 days end at the time of day of the payment; the HIPAA law-enforcement delay (164.412) is a pause with its reason and the statement it rests on: an oral statement's pause ends by itself after `oral_pause_limit_days` (30) unless a written statement, recorded within them, replaces it for the period it states; the pause and its resume are offered for every running notice of the breach at once, in one evidence event, and per notice. The annual log's year is the earlier of the entity's and the regulator's, so no breach is logged a year late. The regulators a profile must name and the incident's impact read obligation-level `applies_to` through the same `obligationsOf` as the clocks, so a business associate is never asked for HHS. Product calls made under the user's standing instruction.
- **ADR-42 UK, Canadian, Singaporean, Indian and Australian regimes; a decision may state the time its clocks run from.** Seven regimes ship as rule documents with templates and golden files: `uk-nis-oes` and `uk-nis-rdsp` (NIS Regulations 2018 reg. 11 and 12, separate because recipient, tests and form differ), `ca-osfi`, `sg-mas`, `in-cert-in`, `au-soci` and `au-ransomware`. Every rule was transcribed from the primary text and fetched on 5 Dec 2026; each card states Clockwork's reading of any ambiguity. Product calls, made under the user's standing instruction to choose the best customer experience: (1) Where the law counts from awareness of a qualifying incident (NIS, MAS discovery, SOCI awareness of the impact), Clockwork counts from awareness of the incident, which is never later, and says so; OSFI names no starting point, and Clockwork counts from awareness, the reading OSFI states for pension plans. (2) MAS: Notice 644 was cancelled on 10 May 2024; the rule follows FSM-N05 and its sister notices (1 hour, 14 days), and treats the 24-hour Initial Incident Report of Circular MAS/TCRS/2025/08 as a deadline because MAS supervises against it. (3) CERT-In applies 6 hours to every Annexure I type (the FAQ's narrower criteria are "not a legal document") and to any entity that marks India as a jurisdiction. (4) SOCI is a judgement checklist with three outcomes; a critical incident owes one 12-hour report, which also meets s.30BD's 72 hours. The oral-report written records (84 h, 48 h) and OSFI's later updates are added by hand, because Clockwork cannot know a report was oral or what schedule a Lead Supervisor sets; OSFI's first update is a soft target a day after the report. (5) The UK Cyber Security and Resilience Bill (bill 4035, at Lords consideration of Commons reasons on 7 Dec 2026), MAS's 2026 consultation and the Indian DPDP breach rule are not in force; they are named in the notes and ship as new rule versions. (6) No calendar was added: none of these laws counts working days, and adding one would widen the calendar enum in v1 outputs. The Australian ransomware report runs 72 hours from the payment, or from awareness that it was made on the entity's behalf, which people record after the fact; anchoring on the time of recording would let a late record move a legal deadline. So the trigger's `event_time` asks for the time with a notifiable outcome; `v1.decisions.record` takes an optional `occurredAt` (additive), refused for any other regime or outcome or in the future beyond the two-minute skew of ADR-22, and stored beside the server's own decision time. A time before the incident was logged is accepted with a warning: a payment can come before anyone opens the incident, and an earlier anchor only makes the deadline earlier. The clocks run from the earliest time any qualifying decision states, across a "no payment" in between, because a payment cannot un-happen: a correction to an earlier time moves the deadline earlier, and a later statement is recorded but never moves it later. `au-ransomware` sets `owes_nothing_until_stated` (ADR-41): most incidents involve no payment, so it owes and asks nothing for an entity until a decision is recorded there, and the board keeps it decidable instead of leaving every incident waiting for "no payment". The board's decision carries the time the clocks use (`occurredAt`) and a later one stated (`restatedAt`), so the explanation, the dialog and the notice field show the anchor and say why a restatement did not move it. The decision dialog asks for the time with no default, because "now" would quietly push the deadline later, and its preview counts from the time entered (the server's preview evaluates now, the latest the deadline can be, and marks the clock `stated` with its length in hours). NYDFS 500.17(c)'s 24 hours from an extortion payment can reuse it. The new facts and the trigger field widen enums inside the output of `v1.regimes.get`, so it moved to `v2.regimes.get` and v1 went in the same change, as in ADR-35; v2 sends the rule document as bounded JSON text (`document`), which the Regime Library parses with its own schema, so later facts never force a v3; the board and decision fields are additive and stay in v1. Golden files may name a profile, so these regimes are tested on their own entities and the Northwind demo profile is unchanged. Recipient channels (MAS-Tx, the ASD portal) change without notice; templates carry the fields the regulator lists, and the notes say where to file.
- **ADR-43 The Entity Profile holds each entity's LEI, reporting currency and regulator contacts, and notices start from them.** Found in real Jira on 6 Dec 2026: after DORA major, the initial notification left ten required fields "To be written", most of them stable facts about the entity. Each entity in `entityProfileSchema` gains optional `lei` (`isLei`: ISO 17442 shape and ISO 7064 mod 97-10, `@clockwork/shared/rules/lei.ts`), `reportingCurrency` (three capitals, no closed list: ISO 4217 changes and regulators name their own) and `contacts {primary?, secondary?}` of `{name, email, phone}` (`isPhoneNumber`: a plus and 7 to 15 digits, E.164's limit, with the separators people write). All are optional, so stored profiles stay valid at `schemaVersion: 1`. Draft sources `entity.lei`, `entity.parentLei` (the same walk to the top of the group as `entity.parentName`), `entity.reportingCurrency`, `entity.contact.{primary,secondary}.{name,email,phone}` and `entity.contact.primary` fill DORA 1.3, 1.7–1.12, 1.14 and 1.15 and the single contact field of GDPR, SOCI, UK NIS (RDSP), NYDFS 500.17(a) and (c) and the contractual template. DORA 1.6 stays a person's: it is about another affected entity. CERT-In's reporter and contact, HIPAA's point of contact, MAS's reporting staff and the Australian ransomware report's entity details ask for more than the profile holds (a role, a postal address, an ABN, two numbers), so they list `entity.contact.primary` under `look_at` instead of being filled half. A profile change names `lei`, `reportingCurrency` and `contacts`, which widened the closed field enum in the outputs of `profile.review` and `profile.history`; both moved to `v2.*` and v1 went in the same change, as in ADR-35. The Northwind demo fills them with plainly fictional values: LEIs under the prefix `DEMO00` with valid check digits, `@northwind.example.com` addresses (RFC 2606), and numbers from Ofcom's drama range (+44 20 7946 0xxx) and NANP's 555-0100 to 0199; `isDemoProfile` still recognises a demo copy stored before them, and one whose details someone changed is the site's own. Product calls, 6 Dec 2026, under the user's standing instruction to choose the best customer experience: (1) these fields are `person` fields with a `prefill`, not `source` fields, so while the profile lacks a value the field reads "To be written" as before, with the law's guidance, rather than "Not known yet"; written over a profile value it is "Edited by a person" and can go back to it, written where the profile had nothing it is the person's; a field saved empty takes the profile's value once there is one. (2) Template versions are not bumped: a template's `version` names the edition of the regulator's form (labels, choices, required fields), which versions and approvals bind to (`onCurrentEdition`), and it did not change; bumping would force every saved notice to be saved and approved again for no change in the form. (3) Contacts are shown only to profile editors (§15). (4) The Setup page does not yet say which regimes' notices lack an LEI or contact: the readiness view would need a new field per entity and the template scan behind it, left for a later change.
- **ADR-44 Awareness is a recorded legal fact; its signs are read synchronously, as the user, within a budget.** Product calls of 6 Dec 2026 under the user's standing instruction. (1) Awareness stays the issue's creation until a person records an `awareness.stated` event (`corrected` with a time, or `kept`); `effectiveAwareness(createdAt, records)` in `domain/awareness/effective.ts` is the only place it is decided, and every evaluation goes through it, so the board, wall, tick, guard, drafts and portfolio agree. Report reads (`loadReports`) include the event. (2) The panel and the agent read the signs synchronously in the resolver, as the user, which `api.md` otherwise forbids for the Teamwork Graph: the review is a question a person asks while looking, the answer is useless later, and an async round trip would need a store for signs that must not outlive the viewer's permissions. Every source runs in parallel inside one 4-second budget; a source that is slow, refused or not connected is reported as unavailable, never as "no sign". (3) Sources: Jira (description, comments, linked issues: `read:jira-work`), JSM Operations alerts (`GET /jsm/ops/api/{cloudId}/v1/alerts`, `read:ops-alert:jira-service-management`), Confluence CQL (`search:confluence`), and the Teamwork Graph curated queries `jiraWorkItemLinkedExternalPullRequests` and `jiraWorkItemLinkedExternalDeployments` (`read:graph:issue:jira`, `read:graph:pull-request:external`, `read:graph:deployment:external`; Preview, ADR-8: a missing scope or connector answers empty). (4) Only explicit, zoned times are read from text (`domain/awareness/statedTime.ts`); a time without a zone would be a guess. (5) Clockwork suggests and never decides: a sign is evidence, a person records awareness, and the statement is bound to a hash of the credible signs before awareness that they saw; any change refuses the recording. The chain stores where and when each cited sign was, never its words, because the record outlives the reader's access to a restricted comment or page. (6) Who may record: anyone who may edit the issue before the first decision; a Compliance Owner after it, or to move awareness later than the ticket (`awareness.record`, `awareness.correct`). Limits: not after the first decision, stated event time or filing; not in the future (two-minute skew, ADR-22); not more than a day before the earliest sign; and not to a time that takes out of scope a regime with a decision, notice or filing. (7) The threshold of 5 minutes and the budget are constants in the composition until the config module carries them. A drill keeps its awareness: its timeline is virtual (ADR-39).
- **ADR-45 An agent may propose a narrative field's words; only a person's save takes them in.** Product call of 6 Dec 2026 under the user's standing instruction. (1) `cw-propose-text` (Rovo action and MCP tool) is the one agent action that writes, and it writes only a `draft.proposed` evidence event: the words, the agent's stated basis, the person who ran it (`via: 'agent'`; the invocation does not say whether Rovo or an MCP client called, so the record claims no more). Its verb is CREATE, so Rovo confirms with the person, and it requires `draft.edit` for the notice, the same role that may write it. (2) `isProposable` (`domain/drafts/proposals.ts`) admits only `long_text` fields filled by a person with no prefill. Times, numbers, choices and every field Clockwork fills are refused, so a proposal can never reach a value the engine reads and deadlines stay deterministic (ADR-4). (3) A proposal is never a value. It waits beside its field until a person saves a version whose `accepted` list names it (its field must be among the save's edits) or dismisses it (`draft.proposal_dismissed`). The latest proposal per field is the one waiting. (4) The times a proposal states are read with the awareness parser (ADR-44, which now also reads the fixed-offset abbreviations CET, CEST, EET, EEST, WET, WEST, BST, EST, EDT, PST and PDT, in capitals only) and flagged when earlier than awareness, so a person sees the contradiction before taking the text. (5) The LLM is the customer's Rovo, on the customer's credits, so this is not the Forge LLM ADR-29 set aside; Clockwork itself still calls no model. The prompt and skill tell the agent to write from the incident's own facts and never to guess a number, cause or name.
- **ADR-46 Clockwork state in JQL through an indexed issue property.** Product call of 8 Dec 2026 under the user's standing instruction; it replaces the custom fields the roadmap named. (1) A `jira:entityProperty` module (`cw-jql`) indexes the issue property `clockwork.state`, a small document derived from the same `evaluate()` the board and the tick use (`jqlDocument`, `src/domain/obligations/jql.ts`): `schemaVersion`; `state`, the most urgent open obligation's state in the summary strip's order (`STATE_URGENCY` in `@clockwork/shared/clock`), `all_filed` when every obligation is submitted, amended or not required, and `none` when the incident starts none; `nextDue`, the earliest due time an open clock counts toward (paused and not-started obligations have none), to the second, because Jira's documented date formats have no milliseconds; `regimes`, the short names of the regimes with rule obligations, sorted, filed ones included (manual obligations are not a regime); and `open`, the obligations not yet filed or found not required. Their JQL names are `clockworkState`, `clockworkNextDue`, `clockworkRegime` and `clockworkOpen`. Custom fields were set aside: a custom field shows only on the screens an admin adds it to, and its values would be one more copy written per issue anyway; an indexed property needs no admin step and works on every incident at once. (2) **A convenience index, never the record.** The property is derived from the evidence log (ADR-20) and Clockwork never reads it for a decision, a deadline or a report. Jira offers no app-only issue property: entity properties can be changed by every app and by anyone with Edit issues (Jira's entity property guide, checked 8 Dec 2026), and Forge app properties are not issue properties and cannot be indexed for JQL. A read-only `jira:customField` is the one app-only alternative, set aside in (1). So Clockwork never trusts its own memory of what it wrote; it repairs instead. (3) `JqlSync` (`src/services/jql`) writes the property as the app (section 15). `withJqlSync` wraps the incident store in the panel and agent composition and in the demo seed, as `withRecordSync` does for the Confluence record, so every change that lands is followed by an unconditional write and no service knows the property exists; a person's action waits for one Jira read, the chain and the profile, in parallel, then one PUT. The tick's incident search already asks Jira for each issue's `clockwork.drill` stamp and now also its `clockwork.state`, at no extra request; after each incident's escalations the tick compares Jira's copy, in canonical JSON, with the document the board gives and writes only where they differ. Time alone moves a clock to due soon and overdue, and an overwritten or deleted copy differs too, so either is corrected within one run: five minutes, for every incident the tick watches (created in the last 90 days, or older with recent activity). Comparing with Jira's own copy needs no bookkeeping table and cannot be fooled by a stale local record of the last write. (4) A failed write never fails the action or the tick: it is logged as `jql.write_failed` and the next change or tick tries again. (5) Drills are never written: their due times are virtual (ADR-39), and a search for real deadlines must not find them, so the document has no drill flag. (6) Jira indexes a property when it is written, so after the module is deployed an incident becomes searchable at its next change or the next tick (five minutes), not before. (7) It holds no incident text, grounds or notice words, because anyone who can browse the issue can read its properties.

## 21. Open technical questions (need a spike or a decision)

1. Exact JSM incident issue type names and the `Major incident` toggle's field id on the target site; the `displayConditions` and the awareness default depend on it.
2. Teamwork Graph relationship names for work item ↔ document ↔ service traversal, and whether JSM services and organizations are reachable through the graph or only via REST. Also whether a persisted query registered on one site runs on every site and in every Forge environment, and how a deploy script supplies the contributor identity that registration needs.
3. Realtime numeric limits per installation (publishes per second). Only resolvers publish, one signal per human action, so the volume is low; still check before launch.
4. Settled (F11, ADR-40): both. The validator is shipped for company- and team-managed projects and an admin adds it to the incident workflow (the Setup page says how); the panel's soft guard works without it. Still to check in real Jira: that the validator appears in the workflow editor and that its message shows on a refused transition.
5. Settled (F2, 30 Oct 2026): the classification tests are transcribed from the primary texts, fetched from the Publications Office's Cellar, which EUR-Lex serves from: DORA from CDR (EU) 2024/1772 Arts. 6, 8 and 9; NIS2 from Implementing Regulation (EU) 2024/2690 Arts. 3 and 10 (managed and managed security service providers) and Directive Art. 23(3) for other entity types; GDPR factors from Arts. 33–34 and EDPB Guidelines 9/2022; SEC factors from Release 33-11216. Golden tests cover every threshold boundary. Clockwork's readings of the ambiguous points (DORA's "two or more of the other thresholds", member states counted including the home state) are stated on the card. Still open: recurring-incident aggregation across incidents, and the IR 2024/2690 articles for other digital entity types.
6. Settled (F7.3, 1 Nov 2026): v2 `POST /wiki/api/v2/spaces` with `roleAssignments` restricts the space at creation, and v2 role assignments change it later; the v1 space-permission endpoints refuse apps. Live on the dev site: the space came up locked to everyone but Clockwork until access was granted.
7. Settled (F3): JSM services cannot be listed or created from Forge (the service registry API is Connect-only and services have moved into Assets), so the seed fills Clockwork's impact catalogue (ADR-24) and creates real JSM organisations for its customers.
8. Settled (F4.3): Forge Realtime needs no scope or manifest entry, and accepts a publish only from a function the frontend invoked.
9. Not yet proven in real Jira (30 Oct 2026), to verify before the demo recording:
   - Settled (F3, 30 Oct 2026): **a legal action submitted from a Forge modal works.** Adding an obligation from the modal ("Track as obligation" on INC-1) was accepted by the resolver and the panel showed the new board, so the modal's context keeps `extension.issue`.
   - **Realtime between two people.** Publishing raises no errors, and a panel ignores its own echo. A second agent account viewing the same incident while the first acts is needed to see "A teammate changed this incident".

---

## 22. Sources (platform)

- Forge SQL overview and limits: https://developer.atlassian.com/platform/forge/storage-reference/sql/ ; schema/migrations: https://developer.atlassian.com/platform/forge/storage-reference/sql-api-schema/ ; tutorial: https://developer.atlassian.com/platform/forge/storage-reference/sql-tutorial/
- Async events API: https://developer.atlassian.com/platform/forge/runtime-reference/async-events-api/
- Scheduled triggers: https://developer.atlassian.com/platform/forge/manifest-reference/modules/scheduled-trigger/
- Forge LLMs models: https://developer.atlassian.com/platform/forge/runtime-reference/forge-llms-models/ ; SDK: https://developer.atlassian.com/platform/forge/runtime-reference/forge-llms-api-reference/ ; module: https://developer.atlassian.com/platform/forge/manifest-reference/modules/llm/
- Rovo agent: https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-agent/ ; action: https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-action/ ; skill: https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-skill/ ; MCP: https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-mcp/
- Jira custom field: https://developer.atlassian.com/platform/forge/manifest-reference/modules/jira-custom-field/ ; workflow validator: https://developer.atlassian.com/platform/forge/manifest-reference/modules/jira-workflow-validator/ ; Jira events: https://developer.atlassian.com/platform/forge/events-reference/jira
- JSM Affected Services: https://developer.atlassian.com/cloud/incidents/rest/api-group-affected-services/ ; JSM organizations: https://developer.atlassian.com/cloud/jira/service-desk/rest/api-group-organization/ ; Assets objects: https://developer.atlassian.com/cloud/assets/rest/api-group-object/
- Teamwork Graph API: https://developer.atlassian.com/platform/teamwork-graph/call-the-teamwork-graph-api/ ; overview (one path at a time): https://developer.atlassian.com/platform/teamwork-graph/ ; limitations: https://developer.atlassian.com/platform/teamwork-graph/limitations-and-considerations/ ; scopes and moving off the EAP scopes: https://developer.atlassian.com/platform/teamwork-graph/scopes/ ; preview announcement: https://developer.atlassian.com/changelog/#CHANGE-3448 ; curated queries: https://developer.atlassian.com/platform/teamwork-graph/curated-queries/ ; persisted Cypher: https://developer.atlassian.com/platform/teamwork-graph/persisted-cypher-queries/ ; migrating from raw Cypher: https://developer.atlassian.com/platform/teamwork-graph/migrate-from-raw-cypher/
- Forge Realtime: https://developer.atlassian.com/platform/forge/realtime/ ; platform quotas index: https://developer.atlassian.com/platform/forge/platform-quotas-and-limits/
