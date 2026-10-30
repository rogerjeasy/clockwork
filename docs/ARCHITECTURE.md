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
  jira:customField:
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
  jira:workflowValidator:
    - key: cw-no-close-with-open-obligations
      name: Clockwork — no open regulatory obligations
      function: validator-open-obligations
      description: Blocks resolution while any Clockwork obligation is open or unacknowledged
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
    - key: validator-open-obligations ; handler: validators/openObligations.handler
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
- All product API calls use `api.asUser()` except: writing app-owned custom fields, posting internal comments, creating the Confluence record, and the scheduler (which has no user). Those use `api.asApp()` and are listed in section 15.

---

## 5. Repository layout

Built in Milestone 0 (30 Oct 2026). Packages for the project, global and admin pages are created when their features start.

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
    handlers/                        composition roots: panel.ts, project.ts, global.ts, admin.ts, triggers, consumers, rovo
  packages/
    shared/                          @clockwork/shared: v1 contracts, envelope, error codes, schemas, time (Luxon wrapper)
    ui-shared/                       @clockwork/ui-shared: platform boundary, typed client, useQuery/useNow, PageShell, states, formatting
    ui-panel/                        jira:issuePanel surface (Vite, React 18, Atlaskit, Compiled)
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

Forge SQL is MySQL-compatible (TiDB), isolated per installation, no foreign keys, SELECT timeout 5 s, 150 DML requests/s, 1 GiB in production. Schema is created via `migrationRunner.enqueue` operations executed by the hourly `sched-migrations` trigger and also kicked on `avi:app:installed` via a queued event; DDL is idempotent (`CREATE TABLE IF NOT EXISTS`). All timestamps are stored as UTC `DATETIME(3)`; time zones are applied at the edges.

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

CREATE TABLE IF NOT EXISTS drill (
  id VARCHAR(36) PRIMARY KEY, scenario VARCHAR(64), issue_key VARCHAR(32), started_by VARCHAR(128),
  started_at DATETIME(3), compression INT NOT NULL DEFAULT 60, report_json JSON
);
```

Storage estimate: a heavy incident produces under 2 MB of rows (events, drafts). 1 GiB supports hundreds of incidents per installation; evidence packs are not stored in SQL (ADR-7).

---

## 7. Rule engine

### 7.1 Regime rule document (DSL)

Each regime is a JSON document validated by `rules/schema/regime.schema.json`:

```json
{
  "id": "eu-dora",
  "version": "2025.02",
  "name": "DORA major ICT-related incident reporting",
  "jurisdiction": "EU",
  "effective_from": "2025-01-17",
  "effective_to": null,
  "citations": [
    { "ref": "Regulation (EU) 2022/2554 Art. 19", "url": "..." },
    { "ref": "CDR (EU) 2025/301 Art. 3-5 (time limits)", "url": "..." },
    { "ref": "CDR (EU) 2024/1772 Art. 1-9 (classification)", "url": "..." },
    { "ref": "ITS (EU) 2025/302 Annex I (template)", "url": "..." }
  ],
  "applicability": {
    "all": [
      {
        "profile.sector_tags": {
          "anyOf": [
            "credit_institution",
            "payment_institution",
            "emi",
            "investment_firm",
            "insurer",
            "casp",
            "trading_venue",
            "ict_tpp"
          ]
        }
      },
      { "profile.jurisdictions": { "anyOf": ["EU"] } }
    ]
  },
  "trigger": {
    "decision_kind": "classification",
    "outcomes": ["major", "not_major"],
    "tests": [
      {
        "id": "critical_function",
        "label": "Critical or important function affected",
        "fact": "services.criticalAffected",
        "op": "eq",
        "value": true,
        "gate": true
      },
      {
        "id": "malicious_access",
        "label": "Successful malicious unauthorised access with possible data loss",
        "fact": "security.maliciousAccessConfirmed",
        "op": "eq",
        "value": true
      },
      {
        "id": "clients",
        "label": "Clients/counterparts/transactions materially affected",
        "fact": "impact.clientsAffectedPct",
        "op": "gte",
        "value": "<threshold from RTS Art. 1-2, encoded here>",
        "criterion": true
      },
      {
        "id": "geography",
        "label": "Geographical spread: more than two member states",
        "fact": "impact.memberStatesAffectedCount",
        "op": "gt",
        "value": 2,
        "criterion": true
      },
      {
        "id": "duration",
        "label": "Duration and service downtime",
        "fact": "impact.durationHours",
        "op": "gte",
        "value": "<threshold>",
        "criterion": true
      },
      {
        "id": "data_losses",
        "label": "Data losses (availability, authenticity, integrity, confidentiality)",
        "fact": "data.lossTypes",
        "op": "nonEmpty",
        "criterion": true
      },
      {
        "id": "economic",
        "label": "Economic impact",
        "fact": "impact.economicImpactEur",
        "op": "gte",
        "value": "<threshold>",
        "criterion": true
      }
    ],
    "rule": {
      "major": {
        "all": [
          "critical_function",
          {
            "any": [
              "malicious_access",
              {
                "atLeast": 2,
                "of": ["clients", "geography", "duration", "data_losses", "economic"]
              }
            ]
          }
        ]
      }
    }
  },
  "obligations": [
    {
      "kind": "initial",
      "counterpart": "profile.regulators[dora]",
      "owner_role": "compliance",
      "approvals": ["legal"],
      "clocks": [
        {
          "anchor": "classification",
          "duration": { "amount": 4, "unit": "hours" },
          "label": "4h from classification"
        },
        {
          "anchor": "awareness",
          "duration": { "amount": 24, "unit": "hours" },
          "label": "24h from awareness"
        }
      ],
      "due": "earliest",
      "template": "eu-dora-initial"
    },
    {
      "kind": "intermediate",
      "counterpart": "profile.regulators[dora]",
      "owner_role": "compliance",
      "approvals": ["legal"],
      "clocks": [
        { "anchor": { "submission_of": "initial" }, "duration": { "amount": 72, "unit": "hours" } }
      ],
      "template": "eu-dora-intermediate"
    },
    {
      "kind": "final",
      "counterpart": "profile.regulators[dora]",
      "owner_role": "compliance",
      "approvals": ["legal", "compliance"],
      "clocks": [
        {
          "anchor": { "submission_of": "intermediate" },
          "duration": { "amount": 1, "unit": "months" }
        }
      ],
      "template": "eu-dora-final"
    }
  ],
  "reclassification": { "requires_rationale": true, "template": "eu-dora-reclassification" }
}
```

Numeric thresholds are left as placeholders in this document on purpose; they must be transcribed from the EUR-Lex text of CDR 2024/1772 with the article number in `citations` (see Open questions).

Two further constructs: a clock may carry `"mode": "soft"` with a `target` instead of a statutory `duration` (GDPR Art. 34, SEC pre-determination, OSFI "or sooner"); and a built-in regime `manual` (always applicable, no trigger tests) backs hand-added obligations with a generic `notice` template. Regimes whose `effective_from` is in the future are loaded as `upcoming`: they are shown, but never instantiate obligations.

### 7.2 Fact vocabulary

Facts are dotted paths into the Incident Context (section 8). The schema lists every fact with type, unit and the sources that can populate it. Rules can only reference facts in the vocabulary (validated at load).

### 7.3 Deterministic due-time algorithm

`dueAt(anchorAt, duration, calendar, tz)`:

- `hours`: `anchorAt + amount*3600s` (UTC arithmetic; DST-safe).
- `calendar_days`: add days in the regulator's time zone, keep wall-clock time; if the wall-clock time does not exist (DST gap) use the next valid instant.
- `business_days` / `working_days`: iterate over days in the regulator's time zone, skipping weekends and dates in the named calendar (`us-federal`, `uk-working`); the due instant is end of the last business day (23:59:59 local) unless the rule specifies "same time of day" **[call]**; SEC uses the next business day end if the anchor falls after close.
- `months`: same day next month in the regulator's zone; clamp to month end (31 Jan + 1 month = 28/29 Feb).
- Multiple clocks on one obligation with `"due": "earliest"` produce the earliest instant; both anchors are kept for display.
- Pauses: `due_at = original_due_at + pause_total_ms` when the rule marks the clock `pausable` (HIPAA law-enforcement delay, SEC AG delay); otherwise pausing is refused.
- Extensions: explicit new due time with justification; original retained.
- Dependencies: a clock whose anchor is `submission_of(kind)` is created in state `not_started` and instantiated by the submission event.
- Soft clocks compute a `due_at` target the same way but derive states `running → target_passed` and never `overdue`.
- Anchor correction: before the first decision, editing the awareness field simply recomputes awareness-anchored clocks. After the first decision the field is locked (`awareness_locked`); a Compliance Owner may run "Correct anchor" with a rationale, which recomputes affected clocks, re-evaluates escalations and appends an `anchor.corrected` evidence event with old and new values.
  Golden tests cover: DST transitions in Europe/Dublin, America/New_York and Australia/Sydney, month-end clamping, US federal holidays around 4-business-day windows, UK working days, leap years.

### 7.4 State machines

Obligation: `needs_decision → not_started → running → due_soon → overdue → submitted → closed`, with `paused` reachable from running/due_soon and `amended` reachable from submitted (creates a follow-on obligation). Soft clocks use `running → target_passed → submitted → closed`. Regimes not yet in force contribute `upcoming` rows that carry no obligation. Clock state is derived every tick from `now`, `due_at`, `paused_at`, `closed_at` and escalation thresholds; state is persisted only as a cache for queries and Realtime.

### 7.5 Evaluation pipeline (pure)

`evaluate(profile, regimes, context, decisions, submissions, now) → {proposals, obligations, clocks, escalations}`. The same function runs in the resolver (for instant feedback after a decision) and in the scheduled tick (for durable state). It is side-effect free and fully unit-tested.

---

## 8. Context Resolver

Produces the Incident Context with provenance for each fact.

| Fact group                                                        | Primary source                                                                        | Fallback                               | Notes                                                                                                           |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------- | -------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `incident.*` (created, summary, priority, status, awareness)      | Jira issue REST (`asUser`)                                                            | —                                      | awareness defaults to created, editable via app field until the first decision                                  |
| `entities.affected`                                               | Entity Profile × Impact Graph (customers' countries, services' owning entity)         | all entities                           | editable in the Confirm modal; drives which regimes and counterparts apply                                      |
| `services.*` (ids, names, criticality, data tags)                 | JSM Incidents REST: Affected Services (beta, `read:incident:jira-service-management`) | Assets AQL `objectType = Service`      | criticality and data tags come from Assets attributes or Compass labels                                         |
| `customers.*` (orgs, countries)                                   | JSM organizations REST + organization properties (country)                            | Assets AQL `objectType = Customer`     | organizations on the incident via the Organizations field; org → country from org property `country` **[call]** |
| `data.*` (categories per service)                                 | Assets attribute `dataCategories` on Service objects                                  | Confluence data inventory page (table) | DPO confirms                                                                                                    |
| `contracts.*` (clauses)                                           | `contract_clause` table seeded from Assets `Contract` objects                         | manual                                 | hours and channel                                                                                               |
| `related.*` (prior incidents, deployments, PRs, runbooks, owners) | Teamwork Graph API (curated fields and persisted Cypher, `asUser`)                    | Jira issue links; Confluence search    | degraded flag when TWG unavailable                                                                              |

Graph reads use a curated GraphQL field where one exists (`jiraWorkItemLinkedExternalDeployments`, `jiraWorkItemLinkedExternalPullRequests`) and persisted Cypher otherwise. Ad-hoc runtime Cypher (`cypherQuery`) is closed to apps that did not use it during the EAP, which includes Clockwork (developer changelog, 15 Oct 2026). A persisted query is registered once against the app id (`POST /gateway/api/twg/cypher-queries` by an app contributor, with a `paramsSchema`); registering identical Cypher returns the same `queryKey`, so it is safe on every deploy. It runs through `api.asUser().requestTeamworkGraph` as `customQuery(queryKey, queryParams, first)`, with `first` capped at 25, and returns `QUERY_NOT_FOUND` (retryable) for about a minute after registration. Parameters set values only, never labels or relationship types, so each traversal shape is its own registered query. Query keys live in the typed config module.

Example persisted Cypher, with `paramsSchema` `[{ name: 'incidentAri', type: 'ARI', required: true }]`:

```cypher
MATCH (i:JiraWorkItem {ari: $incidentAri})-[r]-(x)
WHERE type(r) IN ['atlassian_work_item_is_linked_to_work_item','atlassian_work_item_mentions_document']
RETURN x LIMIT 50
```

Relationship names must be confirmed against the Teamwork Graph object and relationship references during the spike; the resolver treats unknown relationship types as empty results, not errors.

A scope the admin did not grant is not an error either: the object type is treated as unreadable, a missing scope on any hop empties the whole path, and a traversal that can return several types returns only the granted ones. An empty graph result therefore never counts as proof of absence. The Admin health check runs a probe query against the seeded incident, whose links are known, to report whether graph access works.

Caching: the latest context per incident is stored; the resolver refreshes on issue update events (debounced 60 s) and on demand. Traversal runs on the `impact` queue; the UI shows the last context and a "refreshing" marker.

---

## 9. Classification Service

1. Build the checklist from the active regimes' `trigger.tests`, with the current fact value and provenance for each.
2. Compute the deterministic verdict where all facts are known.
3. Where facts are missing or borderline, call Forge LLMs (`chat`, model `claude-sonnet-5`, no temperature) with tools `get_fact(path)`, `list_tests(regime)` and a strict JSON output schema `{regime, proposal, confidence, reasons[], missingFacts[]}`; the system prompt forbids inventing facts and requires citing test ids. The proposal is advisory; the UI labels it as such.
4. On confirmation: write `decision_record` with `facts_hash`, set the app fields (`cw-classification`, `cw-classified-at`) via `asApp`, append evidence events, run `evaluate`, create obligations and clocks, publish Realtime, post an internal comment.

---

## 10. Composer

- Templates live in `rules/templates/*.json`: ordered fields with `id`, `label`, `type`, `required_in` (initial/intermediate/final), `max_len`, `fill` strategy (`fact:<path>`, `computed:<fn>`, `llm`), and `sources` hints.
- Pipeline (on `draft` queue): load context, previous versions and submissions → fill `fact` and `computed` fields deterministically → for `llm` fields call Forge LLMs with tools `get_fact`, `get_previous_field(version, id)`, `list_sources`; the response schema is `{fieldId, value, sources[]}` per field; values without at least one source are rejected and the field marked missing → redaction pass (regex and allow-lists for account numbers, card PANs, emails, names unless the field is a contact field) → persist `draft` with `content_hash = sha256(canonical(fields))` → evidence event → Realtime.
- Diff: field-level JSON diff between versions, rendered in the UI.
- Export: PDF via `pdf-lib` in the `evidence` consumer **[call]** (pure JS, no native deps, runs in Forge), JSON export of the fields, both attached to the incident's Confluence Regulatory Record page (`asApp`, restricted space) and referenced from the draft; the Jira issue receives a link comment only, so draft content never reaches users without a draft role (ADR-7).
- Approval invalidation: any change to `fields_json` creates a new version; approvals bind to `content_hash`; "Record submission" requires approvals for the exact hash.

---

## 11. Evidence Service

- `append(issueKey, type, payload, actor)`: in one SQL transaction read `MAX(seq)` and `hash` of the last event for the issue, compute `hash = sha256(canonical({seq, issue_key, type, payload, actor, at, prev_hash}))`, insert. Genesis `prev_hash` is 64 zeros. Canonicalisation is JSON with sorted keys and no whitespace.
- Verification: `verify(issueKey)` recomputes the chain; the UI can also verify client-side from the exported JSON.
- Confluence record: `evidence` consumer renders ADF (Atlassian Document Format) for the Regulatory Record page and updates it (debounced 30 s per incident) using Confluence REST v2 `asApp`; page id stored on `incident`.
- Evidence pack: ZIP built in memory (`fflate`) with PDF timeline, submitted documents, decision records and the JSON chain; attached to the Confluence Regulatory Record page, with a link comment on the incident (ADR-7).

---

## 12. Scheduling and asynchronous work

- **Clock tick (`fiveMinute`, `timeoutSeconds: 300`)**: select clocks with `closed_at IS NULL` and `due_at < now + 48h` or `paused_at IS NOT NULL`; recompute states; emit escalations whose threshold crossed since `escalation_json.last`; write cache; publish Realtime per incident; post internal comments. Idempotent: thresholds already recorded are skipped, so duplicate or late invocations are harmless. Scheduled triggers are not retried on error; the tick logs and the next run catches up.
- **Drill scheduler (`drill` queue):** a drill incident stores `started_at` and `compression`; the drill consumer evaluates the same pure `evaluate()` with `virtualNow = started_at + (now - started_at) × compression`, emits any escalations, drafts and evidence events (all `DRILL`-prefixed), then re-enqueues itself with `delayInSeconds: 20` until the drill ends or 30 minutes of wall-clock have passed. The 5-minute tick ignores drill incidents.
- **Queues:** `impact`, `draft`, `evidence`, `seed`, `drill`. Push ≤50 events/200 KB per call; events carry `{issueKey, requestId, attempt}`; consumers are idempotent by `requestId` (stored in KVS with 24 h TTL). Retries: return `InvocationError` with `retryAfter` (backoff 30 s → 900 s) for LLM or API rate limits; at-least-once delivery is assumed everywhere.
- **Migrations:** single `migrationRunner` chain executed by `sched-migrations` (hourly) and immediately after install via the `seed` queue (which first runs migrations, then seeds if requested). DDL idempotent, 60 s retry wrapper.
- **Install (`avi:app:installed`) and admin actions** enqueue work rather than doing it inline.

---

## 13. Realtime

- Channels: `incident:{issueKey}` (contextOverrides to the issue) and `project:{projectId}`.
- Backend publishes JSON events `{type: 'clock.updated'|'decision.recorded'|'draft.created'|'approval.recorded'|'submission.recorded'|'context.refreshed'|'escalation', issueKey, summary}` after each state change; payloads carry ids, not full records; the UI re-fetches.
- Frontend subscribes via the UI bridge on mount, unsubscribes on unmount; falls back to a 60 s poll when Realtime is unavailable.
- Numeric Realtime limits (publishes/s per installation) must be checked on the limits page before launch; the tick batches one publish per incident per run.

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

Agent prompt (`prompts/agent.md`): role, answer format, refusal of legal opinions, DRILL prefix rule, instructions to call `cw-classification-status` before answering "should we report", and to always end with the next action and owner. `followUpPrompt` suggests the next obligation.

Skill `regulatory-incident-clocks/SKILL.md`: when to use each action, how to read states, how to handle "no incident key" (ask), and error handling; ≤500 lines; `allowed-tools` lists the three read actions.

MCP (`rovo:mcp`, ≤50 tools): exposes the six read or draft actions; `cw-simulate` and `cw-evidence-pack` are excluded from MCP **[call]** to keep external agents from creating incidents. Admins enable external MCP per installation; clients authenticate via OAuth 2.1 and act as the user. The repo ships `mcp/skill.md` for Claude/Cursor users.

---

## 15. Security model

- **Scopes**: the list in section 3, no `external` fetch. Installation requires org admin because of Teamwork Graph scopes.
- **asUser vs asApp**:

| Operation                                                | Identity | Reason                                                                                   |
| -------------------------------------------------------- | -------- | ---------------------------------------------------------------------------------------- |
| Read incident, services, orgs, Assets, Confluence, graph | asUser   | permission inheritance                                                                   |
| Set app-owned custom fields                              | asApp    | fields are read-only for users                                                           |
| Post internal comments, attach exports                   | asApp    | system actor; comments restricted to internal (JSM `public: false`)                      |
| Create/update Regulatory Record page and space           | asApp    | restricted space owned by the app, permissions granted to mapped roles                   |
| Scheduled tick                                           | asApp    | no user context; reads only app data plus issue status via `asApp` with `read:jira-work` |

- **Roles**: resolved server-side on every resolver and action call by checking the caller's project roles/groups (`asUser` to `/rest/api/3/user/groups` and project role membership, cached 5 min in KVS). The UI only hides; the backend enforces. Roles: compliance, legal, dpo, executive, account, auditor.
- **Auditors**: Clockwork never serves data about an incident the caller cannot open in Jira. The auditor surface is the restricted Confluence Regulatory Records space (pages, submitted drafts and evidence packs are attached there), whose permissions the app grants to the mapped auditor principals at creation.
- **Drafts** are returned only to roles allowed by the regime; the agent and MCP use the same checks.
- **Prompt-injection posture**: incident text is untrusted. The LLM has read-only tools, strict output schemas, and cannot change state; outputs are validated and shown as proposals/drafts; humans approve; approvals bind to hashes.
- **Data handling**: Forge LLMs keep prompts inside Atlassian (Bedrock, no training). No secrets are stored; no webhooks. Logs never include draft content or PII (structured logging with field allow-list).
- **Integrity**: evidence hash chain; approvals and submissions reference content hashes; exported pack includes the chain for offline verification.
- **Tenant isolation**: Forge SQL and KVS are per installation by platform design.

---

## 16. Performance and limits budget

| Concern            | Platform limit (30 Oct 2026 docs)                                                                                 | Clockwork budget                                                                                                |
| ------------------ | ----------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Function runtime   | default 55 s; up to 900 s with `timeoutSeconds` (consumers/scheduled); UI-initiated calls are shorter in practice | resolvers ≤ 3 s typical, never call LLM/graph synchronously                                                     |
| Forge SQL          | SELECT 5 s; DML 10 s; 150 DML req/s; 4 MiB response; 200 tables; 1 GiB prod                                       | ≤ 12 tables; paginate wall queries (200 rows); evidence pack built from streamed pages                          |
| Async events       | 50 events / 200 KB per push; delay ≤ 15 min; retention 24–96 h; at-least-once                                     | one event per job; idempotent consumers                                                                         |
| Scheduled triggers | ≤ 5 per app; `fiveMinute` minimum; no retry; duplicates possible                                                  | 3 used; idempotent tick                                                                                         |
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
| Workflow validator (preview) unavailable             | Soft guard only: the summary strip warns and the agent flags open obligations on resolution                  |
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
- **Tooling**: TypeScript strict, vitest, eslint, Playwright with axe, `forge lint`, all behind `npm run verify`. GitHub Actions runs `npm run verify:ci` (everything except `forge lint`) on every push and pull request, and `forge lint` once `FORGE_EMAIL` and `FORGE_API_TOKEN` repository secrets exist; a `forge deploy -e staging` job on main is added once a staging environment exists, with manual promotion to production.

---

## 20. Architecture decision records

- **ADR-1 Teamwork Graph via API, not connector.** Atlassian's overview states an app can use one path at a time. Clockwork consumes relationships; it does not own external data. Consequence: per-object-type `read:graph:*` scopes, org-admin install, curated fields or persisted Cypher (no ad-hoc Cypher), REST fallbacks mandatory. No allowlisting: the API has been open to every Forge app since it entered preview on 15 Oct 2026 (confirmed by Atlassian support, ECOHELP-179580).
- **ADR-2 Forge SQL as system of record; KVS for config and idempotency keys.** Relational queries (obligations across incidents, joins to drafts and approvals) and transactional chain appends need SQL; KVS is faster for small config.
- **ADR-3 Zero egress in v1.** Buyers in regulated sectors approve "Runs on Atlassian" apps faster; regulator portals have inconsistent APIs; exports plus manual submission record are sufficient and auditable.
- **ADR-4 Deterministic engine with the LLM confined to drafting and explaining.** Legal deadlines must be reproducible and testable; model output is advisory and hash-bound at approval.
- **ADR-5 Custom UI with Atlassian Design System and AG Grid for dense tables.** UI Kit cannot express countdown boards, graph canvases and diff views; ADS keeps it native; AG Grid Community is MIT-licensed.
- **ADR-6 PDF generation with `pdf-lib` inside Forge.** Pure JavaScript, no native binaries, works within memory limits for documents of a few pages.
- **ADR-7 Draft exports and evidence packs stored as attachments on the restricted Confluence Regulatory Record, not as SQL rows and not on the Jira issue.** Row size limit is 6 MiB and packs can exceed it; the Confluence space is restricted to mapped roles, whereas a Jira attachment would be visible to every responder.
- **ADR-8 Preview features (workflow validator, TWG API, rovo:skill) are enhancements, never the only path.** Each has a documented degraded mode.
- **ADR-9 Model selection.** `claude-sonnet-5` for drafting and proposals (quality), `claude-haiku-4-5-20251001` for summaries; both without `temperature`/`top_p`; model ids are config, not code, because retirement dates are published.
- **ADR-10 Roles mapped from Jira project roles and groups.** Avoids a parallel user directory and keeps admin in Jira.
- **ADR-11 Licensing disabled in the hackathon build; free Marketplace listing first.** Judges install from a sharing link with no licence; gating anything would fail judging. Paid tiers come in a later major version.
- **ADR-12 Multiple legal entities per profile, all evaluated per incident by default.** The demo and real groups span entities; the Confirm modal lets the decider narrow the set, and counterparts resolve per entity.
- **ADR-13 Drills run server-side on a virtual clock via chained async events.** Real escalations, drafts and evidence events make the drill a faithful rehearsal and a safe live demo; a client-side simulation is the fallback if time runs short.
- **ADR-14 Soft clocks and the `manual` regime.** Obligations without a statutory period and ad-hoc obligations are modelled explicitly rather than forced into hard deadlines.
- **ADR-15 Backend in `src/` with Forge's default packager.** The default packager (Webpack + ts-loader, using the root `tsconfig.json`) resolves handlers from `src/` and type-checks the build; manual packaging (`bundler: manual@2026`) is a preview feature that skips those checks (ADR-8). Workspace packages are consumed as TypeScript source; Milestone 0 confirmed the packager bundles them. Consequence: the root `tsconfig.json` must allow emit, so type-checking passes `--noEmit` on the command line.
- **ADR-16 React 18 and Compiled 1.x, matched to Atlaskit.** Every top-level `@atlaskit/*` package accepts React 19, but their shared dependencies `@atlaskit/portal` and `@atlaskit/analytics-next` (used by buttons, tooltips and modals) still declare React 18 only, and Atlaskit ships on `@compiled/react` 1.x. The app pins React 18.3.1 through npm `overrides` (one copy in the tree) and uses `@compiled/vite-plugin` 1.1.6 with the `@atlaskit/tokens` Babel plugin so `cssMap` can use `token()`. Revisit when Atlaskit's peers accept React 19.

---

## 21. Open technical questions (need a spike or a decision)

1. Exact JSM incident issue type names and the `Major incident` toggle's field id on the target site; the `displayConditions` and the awareness default depend on it.
2. Teamwork Graph relationship names for work item ↔ document ↔ service traversal, and whether JSM services and organizations are reachable through the graph or only via REST. Also whether a persisted query registered on one site runs on every site and in every Forge environment, and how a deploy script supplies the contributor identity that registration needs.
3. Realtime numeric limits per installation (publishes per second) to size the tick's batching.
4. Whether `jira:workflowValidator` is acceptable for the judges' test site (company-managed JSM project required) or the soft guard should be default.
5. DORA numeric thresholds and NIS2 significance criteria must be transcribed from EUR-Lex by someone with the texts open; the engine is ready for them.
6. Confluence space permission API coverage for restricting the Regulatory Records space to mapped roles at creation time.
7. Whether JSM services can be created by REST for the demo seed; if not, the seed uses Assets `Service` objects (or Clockwork's own service records on Standard plans) as the services source and documents the manual step.
8. Whether Forge Realtime requires a scope or manifest entry in the current release.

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
