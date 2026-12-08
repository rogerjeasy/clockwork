import type {
  AwarenessSignal,
  AwarenessView,
  InputOf,
  SignalSourceStatus,
} from '@clockwork/shared';
import { toEpochMs } from '@clockwork/shared/time';
import { allows } from '../../domain/access/policy';
import {
  assessAwareness,
  awarenessEffects,
  credibleBefore,
  signalsHash,
} from '../../domain/awareness/assess';
import { effectiveAwareness } from '../../domain/awareness/effective';
import type { AwarenessStatement } from '../../domain/awareness/statement';
import { evaluate } from '../../domain/evaluate';
import { PermissionError, ValidationError } from '../../platform/errors';
import type { SignalQuery, SignalReader, SourceRead } from '../../ports/awarenessSignals';
import type { BoardEventsPort } from '../../ports/boardEvents';
import type { JiraPort } from '../../ports/jira';
import { appendOnce } from '../incident/appendOnce';
import {
  createIncidentReader,
  type IncidentReaderDeps,
  type IncidentSnapshot,
} from '../incident/incidentReader';
import { awarenessRules } from './rules';

// F13 Awareness forensics (ADR-44). The panel asks; every source is read as
// the caller, in parallel, inside a budget, so a slow source costs its own
// signs and never the answer. This is the one place a resolver reads the
// Teamwork Graph synchronously, recorded as an exception to api.md in ADR-44.

export interface AwarenessServiceDeps extends IncidentReaderDeps {
  readonly jira: JiraPort;
  readonly readers: readonly SignalReader[];
  /** How long all sources together may take before the slow ones count as unavailable. */
  readonly budgetMs: number;
  /** A sign earlier than awareness by less than this is noise. */
  readonly thresholdMinutes: number;
  readonly newId: () => string;
  readonly events: BoardEventsPort;
}

/** Where the request came from: the platform's context, never the payload. */
export interface Site {
  readonly cloudId: string | null;
  readonly siteUrl: string | null;
}

export interface AwarenessService {
  get(issueKey: string, accountId: string, site: Site): Promise<AwarenessView>;
  record(
    issueKey: string,
    accountId: string,
    site: Site,
    input: InputOf<'v1.awareness.record'>,
  ): Promise<AwarenessView>;
}

interface Gathered {
  readonly signals: readonly AwarenessSignal[];
  readonly sources: readonly SignalSourceStatus[];
}

interface Loaded extends IncidentSnapshot {
  readonly gathered: Gathered;
}

const TIMED_OUT = 'The source took too long to answer.';

function withBudget(reader: SignalReader, query: SignalQuery, ms: number) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<readonly SourceRead[]>((resolve) => {
    timer = setTimeout(() => {
      resolve(
        reader.sources.map((source) => ({
          source,
          status: 'unavailable',
          reason: TIMED_OUT,
          cause: 'failed',
        })),
      );
    }, ms);
  });
  return Promise.race([reader.read(query), late]).finally(() => {
    clearTimeout(timer);
  });
}

export function createAwarenessService(deps: AwarenessServiceDeps): AwarenessService {
  const reader = createIncidentReader(deps);

  async function gather(snapshot: IncidentSnapshot, site: Site): Promise<Gathered> {
    const { issue } = snapshot;
    const query: SignalQuery = {
      issueId: issue.id,
      issueKey: issue.key,
      summary: issue.summary ?? null,
      createdAt: issue.createdAt,
      cloudId: site.cloudId,
      siteUrl: site.siteUrl,
      serviceNames: snapshot.affected?.services.map((service) => service.name) ?? [],
      now: snapshot.now,
    };
    const reads = (
      await Promise.all(deps.readers.map((source) => withBudget(source, query, deps.budgetMs)))
    ).flat();
    const baseline: AwarenessSignal = {
      id: `incident:${issue.id}`,
      source: 'incident',
      kind: 'incident.created',
      strength: 'baseline',
      at: issue.createdAt,
      who: null,
      summary: `${issue.key} raised`,
      link: site.siteUrl && `${site.siteUrl}/browse/${issue.key}`,
    };
    const signals = [
      baseline,
      ...reads.flatMap((read) => (read.status === 'ok' ? read.signals : [])),
    ].sort((a, b) => toEpochMs(a.at) - toEpochMs(b.at) || a.id.localeCompare(b.id));
    const sources: SignalSourceStatus[] = [
      { source: 'incident', status: 'ok' },
      ...reads.map((read): SignalSourceStatus =>
        read.status === 'ok'
          ? { source: read.source, status: 'ok' }
          : { source: read.source, status: 'unavailable', reason: read.reason, cause: read.cause },
      ),
    ];
    return { signals, sources };
  }

  async function load(issueKey: string, accountId: string, site: Site): Promise<Loaded> {
    const snapshot = await reader.read(issueKey, accountId);
    // A drill runs on virtual time: real signs would sit on another timeline (ADR-39).
    const gathered = snapshot.records.drill
      ? { signals: [], sources: [] }
      : await gather(snapshot, site);
    return { ...snapshot, gathered };
  }

  function obligationsAt(snapshot: IncidentSnapshot, awarenessAt: string) {
    if (!snapshot.profile) return [];
    return evaluate({
      profile: snapshot.profile,
      regimes: deps.regimes,
      incident: { ...snapshot.records, awarenessAt },
      now: snapshot.now,
    }).obligations;
  }

  async function view(loaded: Loaded): Promise<AwarenessView> {
    const { issue, records, access } = loaded;
    const awarenessAt = effectiveAwareness(issue.createdAt, records);
    const statement = records.awareness;
    const rules = awarenessRules(loaded);
    const decided = rules.decided;
    const canMoveLater = allows('awareness.correct', access);
    const canRecord =
      !records.drill && (decided ? canMoveLater : allows('awareness.record', access));
    const names = statement ? await deps.jira.getUsers([statement.recordedBy]).catch(() => []) : [];
    if (records.drill) {
      return {
        awarenessAt,
        createdAt: issue.createdAt,
        basis: statement?.outcome ?? 'created',
        statement: null,
        verdict: 'drill',
        earliest: null,
        gapMinutes: null,
        signals: [],
        sources: [],
        effects: [],
        signalsHash: '',
        canRecord: false,
        canMoveLater: false,
        latestAllowed: rules.latestAllowed,
        earliestAllowed: rules.earliestAllowed([]),
      };
    }
    const { signals, sources } = loaded.gathered;
    const assessment = assessAwareness({
      awarenessAt,
      signals,
      statement,
      thresholdMinutes: deps.thresholdMinutes,
    });
    const effects = assessment.earliest
      ? awarenessEffects(
          obligationsAt(loaded, awarenessAt),
          obligationsAt(loaded, assessment.earliest.at),
        )
      : [];
    return {
      awarenessAt,
      createdAt: issue.createdAt,
      basis: statement?.outcome ?? 'created',
      statement: statement
        ? {
            outcome: statement.outcome,
            at: statement.at,
            previousAt: statement.previousAt,
            by: statement.recordedBy,
            byName: names[0]?.displayName ?? null,
            recordedAt: statement.recordedAt,
            reason: statement.reason,
            citedCount: statement.signals.length,
          }
        : null,
      verdict: assessment.verdict,
      earliest: assessment.earliest,
      gapMinutes: assessment.gapMinutes,
      signals: [...signals],
      sources: [...sources],
      effects,
      signalsHash: signalsHash(assessment.credible, deps.sha256),
      canRecord,
      canMoveLater,
      latestAllowed: rules.latestAllowed,
      earliestAllowed: rules.earliestAllowed(signals),
    };
  }

  function change(loaded: Loaded, accountId: string, input: InputOf<'v1.awareness.record'>) {
    const { issue, records, access } = loaded;
    const rules = awarenessRules(loaded);
    const previousAt = effectiveAwareness(issue.createdAt, records);
    const { signals, sources } = loaded.gathered;
    const credible = credibleBefore(signals, previousAt);
    if (signalsHash(credible, deps.sha256) !== input.signalsHash) {
      throw new ValidationError(
        'The signs changed since you opened this review. Look at them again before recording.',
      );
    }
    const at = input.outcome === 'kept' ? previousAt : (input.at ?? previousAt);
    rules.checkTime(at, signals);
    const movesLater = toEpochMs(at) > toEpochMs(issue.createdAt);
    if ((rules.decided || movesLater) && !allows('awareness.correct', access)) {
      throw new PermissionError(
        rules.decided
          ? 'A decision already rests on this awareness. Only a Compliance Owner can change it now.'
          : 'Only a Compliance Owner can record awareness later than the ticket was raised.',
      );
    }
    if (!rules.decided && !allows('awareness.record', access)) throw new PermissionError();
    if (input.outcome === 'corrected') {
      if (at === previousAt) {
        throw new ValidationError('That is already the awareness. Choose Keep to confirm it.');
      }
      rules.checkScope(obligationsAt(loaded, previousAt), obligationsAt(loaded, at));
    }
    const byId = new Map(signals.map((signal) => [signal.id, signal]));
    const cited = input.signalIds.flatMap((id) => {
      const signal = byId.get(id);
      return signal ? [signal] : [];
    });
    if (cited.length !== new Set(input.signalIds).size) {
      throw new ValidationError('A sign you cited is no longer there. Look at the signs again.');
    }
    const statement: AwarenessStatement = {
      id: deps.newId(),
      outcome: input.outcome,
      at,
      previousAt,
      recordedAt: loaded.now,
      recordedBy: accountId,
      reason: input.reason,
      signals: cited.map(({ id, kind, source, at: signalAt, link }) => ({
        id,
        kind,
        source,
        at: signalAt,
        link,
      })),
      seenSignalIds: credible.map((signal) => signal.id),
      unavailableSources: sources
        .filter((source) => source.status === 'unavailable')
        .map((source) => source.source),
      signalsHash: input.signalsHash,
    };
    return { kind: 'awareness' as const, statement };
  }

  return {
    async get(issueKey, accountId, site) {
      return view(await load(issueKey, accountId, site));
    },

    record(issueKey, accountId, site, input) {
      const { idempotencyKey, ...request } = input;
      return appendOnce(deps, {
        load: () => load(issueKey, accountId, site),
        idempotencyKey,
        request: { kind: 'awareness', ...request },
        actor: accountId,
        change: (loaded) => {
          if (loaded.records.drill) {
            throw new ValidationError('A drill runs on its own timeline; awareness is fixed.');
          }
          return change(loaded, accountId, input);
        },
        answer: view,
      });
    },
  };
}
