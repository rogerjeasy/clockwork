/**
 * Jira labels Clockwork puts on the incidents it creates, so every surface can
 * tell them apart: Drill Mode's rehearsals (F10) and the demo seed's (F12).
 */
export const CLOCKWORK_LABELS = {
  drill: 'clockwork-drill',
  demo: 'clockwork-demo',
} as const;
