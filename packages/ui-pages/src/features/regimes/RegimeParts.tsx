import Heading from '@atlaskit/heading';
import { Anchor, Stack } from '@atlaskit/primitives/compiled';
import type { Regime } from '@clockwork/shared/rules';
import { Card } from '@clockwork/ui-shared';
import type { ReactNode } from 'react';
import { citation } from './describe';

// The pieces of a regime's page that carry no styles of their own.

/** A link to the primary source a rule element names, or nothing when it names none. */
export function Source({ regime, id }: { readonly regime: Regime; readonly id: string }) {
  const source = citation(regime, id);
  if (!source) return null;
  return (
    <Anchor href={source.url} target="_blank">
      {source.ref}
    </Anchor>
  );
}

/** One titled part of a regime's page. */
export function Section({
  title,
  children,
}: {
  readonly title: string;
  readonly children: ReactNode;
}) {
  return (
    <Card label={title}>
      <Stack space="space.100">
        <Heading size="xsmall" as="h3">
          {title}
        </Heading>
        {children}
      </Stack>
    </Card>
  );
}
