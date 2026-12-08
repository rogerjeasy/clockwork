/** A run of comment text, an @mention (which makes Jira notify that account), or a link. */
export type CommentSegment =
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'mention'; readonly accountId: string }
  | { readonly kind: 'link'; readonly text: string; readonly href: string };

/** A comment as paragraphs of segments; adapters render it in the product's format. */
export type CommentBody = readonly (readonly CommentSegment[])[];

/** Internal notes on an incident, posted as the app. */
export interface CommentPort {
  /**
   * Adds a comment the service team sees and customers never do (DESIGN.md §6).
   * Resolves with the comment's id, or null when Jira's answer did not give one.
   */
  addInternal(issueId: string, body: CommentBody): Promise<string | null>;
}
