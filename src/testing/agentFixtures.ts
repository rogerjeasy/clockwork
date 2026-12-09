// The agent's services, built from the same fakes as the panel's service tests
// (F8, F9): the Northwind incident INC-412 with DORA major and GDPR risk decided.
import type { ChainCheck, EvidenceView } from '@clockwork/shared';
import type { EntityProfile } from '@clockwork/shared/rules';
import { vi } from 'vitest';
import { BUILTIN_REGIMES, DEMO_CATALOGUE, DEMO_LINKS, DEMO_PROFILE } from '../domain/rules/builtin';
import type { ProjectAccess } from '../ports/access';
import type { IncidentTextPort } from '../ports/incidentText';
import type { TrackedIncident } from '../ports/jira';
import type { ViewerPlace } from '../ports/viewer';
import { createAgentService } from '../services/agent/agentService';
import { createClassifyService } from '../services/classify/classifyService';
import { createClockService } from '../services/clocks/clockService';
import { createImpactService } from '../services/impact/impactService';
import { createRegimeLibrary } from '../services/regimes/regimeLibrary';
import { createWallService } from '../services/wall/wallService';
import { COMPLIANCE, ISSUE, NOW, PEOPLE, setup } from './draftFixtures';
import { fakeIncidentText } from './fakes';
import { createFakeServiceDesk } from './impactFakes';

export const SITE = 'https://northwind.atlassian.net';

export const VALID_CHAIN: ChainCheck = {
  status: 'valid',
  events: 3,
  headHash: 'a'.repeat(64),
  verifiedAt: NOW,
};

/** The Evidence tab's view of INC-412 before a Confluence record exists. */
export const UNRECORDED: EvidenceView = {
  generatedAt: NOW,
  issueKey: ISSUE.key,
  entries: [],
  omitted: 0,
  head: { seq: 3, hash: 'a'.repeat(64) },
  people: [],
  degraded: [],
  can: { exportPack: true },
};

export const EVIDENCE: EvidenceView = {
  ...UNRECORDED,
  record: {
    status: 'ready',
    url: 'https://northwind.atlassian.net/wiki/spaces/RR/pages/1',
    syncedAt: NOW,
  },
};

/** INC-412 as the incident search finds it. */
export const TRACKED: TrackedIncident = {
  ...ISSUE,
  projectName: 'Incidents',
  assignee: null,
  labels: [],
};

export async function agentSetup(
  access: ProjectAccess = COMPLIANCE,
  options: {
    readonly profile?: EntityProfile | null;
    readonly viewer?: ViewerPlace;
    readonly found?: readonly TrackedIncident[];
    /** `forbidden` when the caller lacks Browse users. */
    readonly users?: 'forbidden';
    /** The incident's description and comments a fact proposal quotes (ADR-49). */
    readonly incidentText?: IncidentTextPort;
  } = {},
) {
  const ready = await setup(access, {
    users: options.users ?? PEOPLE,
    ...(options.profile !== undefined && { profile: options.profile }),
  });
  const { deps } = ready;
  const shared = {
    jira: deps.jira,
    incidents: deps.incidents,
    profiles: deps.profiles,
    catalogue: deps.catalogue,
    access: deps.access,
    regimes: BUILTIN_REGIMES,
    now: deps.now,
    sha256: deps.sha256,
    events: deps.events,
  };
  const clocks = createClockService({
    ...shared,
    grounds: () => Promise.resolve({ factsHash: '0'.repeat(64), record: null }),
    newId: deps.newId,
  });
  const classification = createClassifyService({
    ...shared,
    organizations: deps.organizations,
    incidentText: options.incidentText ?? fakeIncidentText(''),
    newId: deps.newId,
  });
  const impact = createImpactService({
    ...shared,
    organizations: deps.organizations,
    serviceDesk: createFakeServiceDesk().desk,
    demo: { profile: DEMO_PROFILE, catalogue: DEMO_CATALOGUE, ...DEMO_LINKS },
  });
  const wall = createWallService({
    search: {
      recentIncidents: () => Promise.resolve(options.found ?? [TRACKED]),
      incidentsByIds: () => Promise.resolve([]),
      project: () => Promise.resolve(null),
    },
    incidents: deps.incidents,
    profiles: deps.profiles,
    catalogue: deps.catalogue,
    jira: deps.jira,
    regimes: BUILTIN_REGIMES,
    now: deps.now,
  });
  const evidence = {
    get: vi.fn(() => Promise.resolve(EVIDENCE)),
    verify: vi.fn((): Promise<ChainCheck> => Promise.resolve(VALID_CHAIN)),
  };
  const agent = createAgentService({
    clocks,
    wall,
    classification,
    impact,
    drafts: ready.service,
    evidence,
    library: createRegimeLibrary({
      regimes: BUILTIN_REGIMES,
      profiles: deps.profiles,
      now: deps.now,
    }),
    incidents: deps.incidents,
    viewer: options.viewer ?? {
      timeZone: () => Promise.resolve('Europe/Berlin'),
      siteUrl: () => Promise.resolve(SITE),
    },
    regimes: BUILTIN_REGIMES,
    now: () => NOW,
  });
  return { ...ready, agent, evidence, clocks, classification, impact, wall };
}
