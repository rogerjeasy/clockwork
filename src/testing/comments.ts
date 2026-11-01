import type { CommentSegment } from '../ports/comments';

/** A comment segment as a person reads it: mentions as @account, links as their text. */
export function segmentText(segment: CommentSegment): string {
  return segment.kind === 'mention' ? `@${segment.accountId}` : segment.text;
}
