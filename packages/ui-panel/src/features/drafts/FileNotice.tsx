import Button from '@atlaskit/button/new';
import { cssMap } from '@atlaskit/css';
import { Box, Inline, Stack, Text } from '@atlaskit/primitives/compiled';
import SectionMessage, { SectionMessageAction } from '@atlaskit/section-message';
import {
  NOTICE_FORMATS,
  type BoardObligation,
  type DraftsView,
  type NoticeFormat,
} from '@clockwork/shared';
import { formatDual } from '@clockwork/shared/time';
import { useClient, usePlatformContext } from '@clockwork/ui-shared';
import { useEffect, useState } from 'react';
import { DRAFTS_COPY } from '../../copy';
import { download, fileUrl, type NoticeFile } from './download';

const F = DRAFTS_COPY.file;

const styles = cssMap({ wrap: { minWidth: '0', overflowWrap: 'anywhere' } });
const FORMAT_NAME = { pdf: 'PDF', json: 'JSON' } as const satisfies Record<NoticeFormat, string>;

type SavedVersion = NonNullable<NonNullable<DraftsView['selected']>['version']>;

interface Exported {
  readonly file: NoticeFile;
  readonly version: number;
  readonly format: NoticeFormat;
  readonly url: string;
}

/**
 * Takes the saved version out of Clockwork and records its filing (F5.2):
 * exports wait for the required fields (E4), and a submission recorded here
 * names the version that was filed (E8).
 */
export function FileNotice(props: {
  readonly obligationKey: string;
  readonly version: SavedVersion;
  readonly missingRequired: number;
  /** The obligation on the board, for whether it can be filed now or already was. */
  readonly obligation: BoardObligation | undefined;
  readonly onRecord: () => void;
}) {
  const client = useClient();
  const { timezone } = usePlatformContext();
  const [busy, setBusy] = useState<NoticeFormat | null>(null);
  const [exported, setExported] = useState<Exported | null>(null);
  const [error, setError] = useState<string | null>(null);
  const url = exported?.url;
  // The file stays offered until another replaces it or the notice closes.
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );

  const take = async (format: NoticeFormat) => {
    setBusy(format);
    setError(null);
    const envelope = await client.invoke('v1.drafts.export', {
      obligationKey: props.obligationKey,
      version: props.version.number,
      format,
      idempotencyKey: crypto.randomUUID(),
    });
    setBusy(null);
    if (!envelope.ok) {
      setError(envelope.error.message);
      return;
    }
    const next = {
      file: envelope.data,
      version: props.version.number,
      format,
      url: fileUrl(envelope.data),
    };
    download(next.url, next.file.filename);
    setExported(next);
  };

  const ready = props.missingRequired === 0;
  const { submission } = props.obligation ?? {};
  return (
    <Box as="section" aria-label={F.region}>
      <Stack space="space.100">
        <Text as="p" size="small" color="color.text.subtle">
          {ready ? F.exportsSaved(props.version.number) : F.needsRequired}
        </Text>
        <Inline space="space.100" shouldWrap>
          {NOTICE_FORMATS.map((format) => (
            <Button
              key={format}
              isDisabled={!ready || (busy !== null && busy !== format)}
              isLoading={busy === format}
              onClick={() => {
                void take(format);
              }}
            >
              {format === 'pdf' ? F.exportPdf : F.exportJson}
            </Button>
          ))}
          {props.obligation?.actions?.recordSubmission === true && (
            <Button appearance="primary" onClick={props.onRecord}>
              {F.record}
            </Button>
          )}
        </Inline>
        {submission && (
          <Text as="p" size="small">
            {submission.draft
              ? F.submittedVersion(
                  formatDual(submission.submittedAt, timezone),
                  submission.draft.version,
                )
              : F.submitted(formatDual(submission.submittedAt, timezone))}
          </Text>
        )}
        {/* Live regions stay mounted, so a screen reader hears what appears in them. */}
        <Box role="alert">
          {error !== null && (
            <SectionMessage appearance="error">
              <Text as="p">{error}</Text>
            </SectionMessage>
          )}
        </Box>
        <Box role="status">
          {exported && (
            <SectionMessage
              appearance={exported.file.approximated ? 'warning' : 'success'}
              actions={
                <SectionMessageAction
                  onClick={() => {
                    download(exported.url, exported.file.filename);
                  }}
                >
                  {F.downloadAgain}
                </SectionMessageAction>
              }
            >
              <Stack space="space.050">
                {/* A file name has no spaces to break at in a narrow panel. */}
                <Box xcss={styles.wrap}>
                  <Text as="p">
                    {F.exported(
                      exported.version,
                      FORMAT_NAME[exported.format],
                      exported.file.filename,
                    )}
                  </Text>
                </Box>
                {exported.file.masked > 0 && <Text as="p">{F.masked(exported.file.masked)}</Text>}
                {exported.file.approximated && <Text as="p">{F.approximated}</Text>}
              </Stack>
            </SectionMessage>
          )}
        </Box>
      </Stack>
    </Box>
  );
}
