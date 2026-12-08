// Forge SQL schema, changed only by appending a numbered migration; an applied
// migration is never edited (docs/standards/engineering.md, "Data"). The runner
// can apply DDL and crash before recording it, so every statement is idempotent.
//
// Instants are stored as the exact ISO-8601 strings the app hashes: Forge SQL
// returns DATETIME values in another format, which would break the evidence
// chain. Payloads are TEXT, as the docs advise against JSON columns.

export interface Migration {
  readonly name: string;
  readonly statement: string;
}

export const MIGRATIONS: readonly Migration[] = [
  {
    name: 'v001_evidence_event',
    statement: `CREATE TABLE IF NOT EXISTS evidence_event (
      issue_key VARCHAR(255) NOT NULL,
      seq BIGINT NOT NULL,
      type VARCHAR(64) NOT NULL,
      payload_json MEDIUMTEXT NOT NULL,
      actor VARCHAR(128) NOT NULL,
      at VARCHAR(32) NOT NULL,
      prev_hash CHAR(64) NOT NULL,
      hash CHAR(64) NOT NULL,
      idempotency_key VARCHAR(64) NOT NULL,
      schema_version INT NOT NULL,
      PRIMARY KEY (issue_key, seq),
      UNIQUE KEY uq_evidence_idempotency (idempotency_key)
    )`,
  },
  {
    name: 'v002_entity_profile',
    statement: `CREATE TABLE IF NOT EXISTS entity_profile (
      id VARCHAR(36) NOT NULL PRIMARY KEY,
      profile_json MEDIUMTEXT NOT NULL,
      schema_version INT NOT NULL,
      updated_at VARCHAR(32) NOT NULL
    )`,
  },
  // Replaces evidence_event (v001), which was keyed by issue key and lost its
  // chain when an issue moved project. v001 is never edited or dropped; it held
  // only development test data and is no longer read.
  {
    name: 'v003_incident_event',
    statement: `CREATE TABLE IF NOT EXISTS incident_event (
      issue_id VARCHAR(32) NOT NULL,
      seq BIGINT NOT NULL,
      issue_key VARCHAR(255) NOT NULL,
      type VARCHAR(64) NOT NULL,
      payload_json MEDIUMTEXT NOT NULL,
      actor VARCHAR(128) NOT NULL,
      at VARCHAR(32) NOT NULL,
      prev_hash CHAR(64) NOT NULL,
      hash CHAR(64) NOT NULL,
      idempotency_key VARCHAR(64) NOT NULL,
      request_hash CHAR(64) NOT NULL,
      schema_version INT NOT NULL,
      PRIMARY KEY (issue_id, seq),
      UNIQUE KEY uq_incident_event_idempotency (idempotency_key)
    )`,
  },
  // The impact catalogue (ADR-24): one document per installation, so an edit
  // is a single statement; `version` makes every write compare-and-set.
  {
    name: 'v004_impact_catalogue',
    statement: `CREATE TABLE IF NOT EXISTS impact_catalogue (
      id VARCHAR(36) NOT NULL PRIMARY KEY,
      catalogue_json MEDIUMTEXT NOT NULL,
      version INT NOT NULL,
      schema_version INT NOT NULL,
      updated_at VARCHAR(32) NOT NULL
    )`,
  },
  // Site-wide settings as a hash-chained log (F1.1 P5): the Entity Profile and
  // the role mapping. The (kind, version) key makes each save compare-and-set;
  // entity_profile (v002) stays the version-0 profile until the first edit.
  {
    name: 'v005_setting_event',
    statement: `CREATE TABLE IF NOT EXISTS setting_event (
      kind VARCHAR(32) NOT NULL,
      version INT NOT NULL,
      doc_json MEDIUMTEXT NOT NULL,
      reason TEXT NULL,
      actor VARCHAR(128) NOT NULL,
      at VARCHAR(32) NOT NULL,
      prev_hash CHAR(64) NOT NULL,
      hash CHAR(64) NOT NULL,
      idempotency_key VARCHAR(64) NOT NULL,
      request_hash CHAR(64) NOT NULL,
      schema_version INT NOT NULL,
      PRIMARY KEY (kind, version),
      UNIQUE KEY uq_setting_event_idempotency (idempotency_key)
    )`,
  },
  // Where the Confluence record stands (F7.3): the space, whether Confluence
  // answered, and each incident's page. Bookkeeping only; the evidence log
  // stays the record, and a lost row is found again by key and title.
  {
    name: 'v006_record_state',
    statement: `CREATE TABLE IF NOT EXISTS record_state (
      id VARCHAR(64) NOT NULL PRIMARY KEY,
      doc_json MEDIUMTEXT NOT NULL,
      updated_at VARCHAR(32) NOT NULL
    )`,
  },
  // The Northwind demo's job (F12, ADR-38): one row, its steps and what it
  // created, written compare-and-set on `version` by the resolver and the
  // seed consumer.
  {
    name: 'v007_seed_job',
    statement: `CREATE TABLE IF NOT EXISTS seed_job (
      id VARCHAR(64) NOT NULL PRIMARY KEY,
      doc_json MEDIUMTEXT NOT NULL,
      version INT NOT NULL,
      updated_at VARCHAR(32) NOT NULL
    )`,
  },
  // Drill Mode's register (F10, ADR-39): one row per drill, for the Drills page
  // and the drill's report. `beat` makes the drill queue's chained events
  // compare-and-set; the incident's evidence chain stays the record of its time.
  {
    name: 'v008_drill',
    statement: `CREATE TABLE IF NOT EXISTS drill (
      id VARCHAR(36) NOT NULL PRIMARY KEY,
      status VARCHAR(16) NOT NULL,
      doc_json MEDIUMTEXT NOT NULL,
      report_json MEDIUMTEXT NULL,
      beat INT NOT NULL,
      beat_at VARCHAR(32) NULL,
      issue_id VARCHAR(32) NULL,
      restarts INT NOT NULL DEFAULT 0,
      created_at VARCHAR(32) NOT NULL,
      idempotency_key VARCHAR(64) NOT NULL,
      request_hash CHAR(64) NOT NULL,
      schema_version INT NOT NULL,
      UNIQUE KEY uq_drill_idempotency (idempotency_key)
    )`,
  },
  // Clockwork's state in JQL (ADR-46): the hash of the `clockwork.state`
  // document last written to each incident, so the tick writes only changes.
  // Bookkeeping only; a lost row costs one extra write.
  {
    name: 'v009_jql_state',
    statement: `CREATE TABLE IF NOT EXISTS jql_state (
      issue_id VARCHAR(32) NOT NULL PRIMARY KEY,
      doc_hash CHAR(64) NOT NULL,
      updated_at VARCHAR(32) NOT NULL
    )`,
  },
];

/** The part of `@forge/sql`'s migration runner this module uses. */
export interface MigrationRunnerLike {
  enqueue(name: string, statement: string): MigrationRunnerLike;
  run(): Promise<string[]>;
}

/** Enqueues every migration and applies those not yet recorded; returns the names applied. */
export function runMigrations(runner: MigrationRunnerLike): Promise<string[]> {
  for (const { name, statement } of MIGRATIONS) runner.enqueue(name, statement);
  return runner.run();
}

/**
 * Runs the migrations once per process, before the first use of a table
 * shipped in a minor version (the seed job, the drill register): the hourly
 * trigger would otherwise apply it up to an hour after the deploy. Every SQL
 * client waits for it (`src/composition/sql.ts`). A failure is retried on the
 * next call.
 */
export function migrateOnce(runner: MigrationRunnerLike): () => Promise<void> {
  let done: Promise<void> | null = null;
  return () => {
    done ??= runMigrations(runner).then(
      () => undefined,
      (error: unknown) => {
        done = null;
        throw error;
      },
    );
    return done;
  };
}
