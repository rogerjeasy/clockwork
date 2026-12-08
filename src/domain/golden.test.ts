import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { evaluate } from './evaluate';
import { obligationKey } from './obligations/records';
import { BUILTIN_REGIMES, DEMO_PROFILE, loadProfile } from './rules/builtin';

// Golden tests per regime (ARCHITECTURE.md §19): legal scenarios whose expected
// instants were computed separately with Python's zoneinfo when each case was
// written, not by this engine. Every regime that defines obligations must have
// a file in rules/golden/.

const DIR = fileURLToPath(new URL('../../rules/golden/', import.meta.url));

// Regimes the Northwind demo does not trigger are tested against a profile of
// their own, named by the file: `<name>.profile.json` beside the goldens.
const goldenSchema = z.strictObject({
  regime: z.string(),
  profile: z.string().optional(),
  entity: z.string(),
  cases: z
    .array(
      z.strictObject({
        name: z.string(),
        /** The profile entity this case reports for, when not the file's. */
        entity: z.string().optional(),
        /** Replaces the entity's sector tags, to test exclusions such as CDR 2025/301 Art. 5(5). */
        sectorTags: z.array(z.string()).optional(),
        /** Replaces the entity's zone, to test an entity and a regulator in different zones. */
        zone: z.string().optional(),
        /** Adds regulators to the entity's profile, by key. */
        regulators: z
          .record(
            z.string(),
            z.strictObject({ name: z.string(), shortName: z.string(), zone: z.string() }),
          )
          .optional(),
        awarenessAt: z.string(),
        decisions: z.array(
          z.strictObject({
            outcome: z.string(),
            decidedAt: z.string(),
            /** The event time the decision states, for a regime that asks (ADR-42). */
            occurredAt: z.string().optional(),
          }),
        ),
        submissions: z
          .array(z.strictObject({ kind: z.string(), submittedAt: z.string() }))
          .default([]),
        /** Pauses such as a HIPAA law-enforcement delay (45 CFR 164.412). */
        pauses: z
          .array(
            z.strictObject({
              kind: z.string(),
              pausedAt: z.string(),
              resumedAt: z.string().nullable(),
              statement: z.enum(['oral', 'written']).optional(),
              until: z.string().optional(),
            }),
          )
          .default([]),
        now: z.string(),
        expect: z.record(
          z.string(),
          z.strictObject({
            state: z.string(),
            dueAt: z.string().nullable().optional(),
            governing: z.string().optional(),
            reliefUntil: z.string().nullable().optional(),
          }),
        ),
      }),
    )
    .min(1),
});

const files = readdirSync(DIR).filter((file) => file.endsWith('.golden.json'));
const goldens = files.map((file) =>
  goldenSchema.parse(JSON.parse(readFileSync(`${DIR}${file}`, 'utf8'))),
);

describe('golden files', () => {
  it('cover every built-in regime that defines obligations', () => {
    // A regime may have several files, such as DORA on each national calendar.
    const covered = [...new Set(goldens.map((golden) => golden.regime))].toSorted();
    const required = BUILTIN_REGIMES.filter((regime) => regime.obligations.length > 0)
      .map((regime) => regime.id)
      .toSorted();
    expect(covered).toEqual(required);
  });
});

for (const golden of goldens) {
  const regime = BUILTIN_REGIMES.find((candidate) => candidate.id === golden.regime);
  describe(`golden: ${golden.regime}`, () => {
    it.each(golden.cases)('$name', (scenario) => {
      if (!regime) throw new Error(`Unknown regime ${golden.regime}`);
      const entityId = scenario.entity ?? golden.entity;
      const base =
        golden.profile === undefined
          ? DEMO_PROFILE
          : loadProfile(JSON.parse(readFileSync(`${DIR}${golden.profile}.profile.json`, 'utf8')));
      const profile = {
        ...base,
        entities: base.entities.map((entity) =>
          entity.id === entityId
            ? {
                ...entity,
                sectorTags: scenario.sectorTags ?? entity.sectorTags,
                zone: scenario.zone ?? entity.zone,
                regulators: { ...entity.regulators, ...scenario.regulators },
              }
            : entity,
        ),
      };
      const result = evaluate({
        profile,
        regimes: [regime],
        now: scenario.now,
        incident: {
          awarenessAt: scenario.awarenessAt,
          entityIds: [entityId],
          decisions: scenario.decisions.map((decision, index) => ({
            id: `d${String(index)}`,
            regimeId: regime.id,
            entityIds: [entityId],
            kind: regime.trigger.decision_kind,
            outcome: decision.outcome,
            decidedAt: decision.decidedAt,
            occurredAt: decision.occurredAt,
            decidedBy: 'golden',
          })),
          submissions: scenario.submissions.map((submission, index) => ({
            id: `s${String(index)}`,
            obligationKey: obligationKey(entityId, regime.id, submission.kind),
            submittedAt: submission.submittedAt,
            recordedAt: submission.submittedAt,
            recordedBy: 'golden',
            channel: 'portal' as const,
            reference: null,
          })),
          pauses: scenario.pauses.map((pause, index) => ({
            id: `p${String(index)}`,
            obligationKey: obligationKey(entityId, regime.id, pause.kind),
            pausedAt: pause.pausedAt,
            resumedAt: pause.resumedAt,
            reason: 'golden',
            statement: pause.statement,
            until: pause.until,
          })),
          extensions: [],
          manualObligations: [],
        },
      });
      for (const [kind, expected] of Object.entries(scenario.expect)) {
        const obligation = result.obligations.find((candidate) => candidate.kind === kind);
        // `absent`: the entity owes nothing of this kind (an unrecorded event, another role).
        if (expected.state === 'absent') {
          expect(obligation, `obligation ${kind}`).toBeUndefined();
          continue;
        }
        expect(obligation, `obligation ${kind}`).toBeDefined();
        const actual: Record<string, unknown> = { state: obligation?.state };
        if (expected.dueAt !== undefined) actual['dueAt'] = obligation?.dueAt;
        if (expected.governing !== undefined) {
          actual['governing'] = obligation?.clocks.find(
            (clock) => clock.status === 'governing',
          )?.id;
        }
        if (expected.reliefUntil !== undefined)
          actual['reliefUntil'] = obligation?.relief?.latestAt ?? null;
        expect(actual, kind).toEqual(expected);
      }
    });
  });
}
