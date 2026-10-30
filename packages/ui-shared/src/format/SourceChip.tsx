import Tag from '@atlaskit/tag';
import { COPY } from '../copy';

/** Shows where a value came from (DESIGN.md principle 4: evidence is visible). */
export function SourceChip({ source }: { source: string }) {
  return <Tag text={`${COPY.sourcePrefix} ${source}`} isRemovable={false} />;
}
