import { Box, Stack, Text } from '@atlaskit/primitives/compiled';
import SectionMessage from '@atlaskit/section-message';
import { cssMap } from '@atlaskit/css';
import { token } from '@atlaskit/tokens';
import {
  DegradedBanner,
  EmptyState,
  LoadingSkeleton,
  QueryBoundary,
  useLiveView,
} from '@clockwork/ui-shared';
import { useState } from 'react';
import { EVIDENCE_TAB_COPY } from '../../copy';
import { ChainCheck } from './ChainCheck';
import { EvidenceEntry } from './EvidenceEntry';
import { PackExport } from './PackExport';
import { RecordStatus } from './RecordStatus';
import { Replay } from './Replay';

const C = EVIDENCE_TAB_COPY;
const styles = cssMap({
  list: {
    paddingInlineStart: token('space.0'),
    marginBlock: token('space.0'),
    listStyle: 'none',
    minWidth: '0',
  },
});

export interface EvidenceTabProps {
  /** Changes with every poll and teammate signal the panel receives. */
  readonly liveVersion: number;
}

/** The Evidence tab (DESIGN.md S8, F7.1): the incident's record, its check, and its pack. */
export default function EvidenceTab(props: EvidenceTabProps) {
  const live = useLiveView('v1.evidence.get', {}, props.liveVersion);
  const [copied, setCopied] = useState<boolean | null>(null);
  return (
    <Box as="section" aria-label={C.region}>
      <QueryBoundary query={live.query} loading={<LoadingSkeleton lines={4} />}>
        {(initial) => {
          const view = live.view ?? initial;
          if (view.entries.length === 0) {
            return <EmptyState title={C.empty.title} description={C.empty.description} />;
          }
          const nameOf = (accountId: string) =>
            view.people.find((p) => p.accountId === accountId)?.displayName ?? accountId;
          return (
            <Stack space="space.200">
              {view.demo && (
                <SectionMessage appearance="warning" title={C.demo.title} headingLevel="h3">
                  <Text as="p">{C.demo.body}</Text>
                </SectionMessage>
              )}
              {view.degraded.includes('people') && (
                <DegradedBanner title={C.degraded.peopleTitle} body={C.degraded.peopleBody} />
              )}
              <Text as="p" color="color.text.subtle">
                {C.intro}
              </Text>
              {view.can.exportPack && <PackExport />}
              {view.record && <RecordStatus record={view.record} />}
              <ChainCheck />
              <Replay />
              <Box>
                {view.omitted > 0 && (
                  <Text as="p" size="small" color="color.text.subtle">
                    {C.omitted(view.omitted)}
                  </Text>
                )}
                {/* Stays mounted while empty, so a screen reader hears what appears in it. */}
                <Box role="status">
                  {copied !== null && (
                    <Text as="p" size="small">
                      {copied ? C.hash.copied : C.hash.failed}
                    </Text>
                  )}
                </Box>
                <Box as="ol" xcss={styles.list} aria-label={C.region}>
                  {view.entries.map((entry) => (
                    <EvidenceEntry
                      key={entry.seq}
                      entry={entry}
                      nameOf={nameOf}
                      onCopied={setCopied}
                    />
                  ))}
                </Box>
              </Box>
            </Stack>
          );
        }}
      </QueryBoundary>
    </Box>
  );
}
