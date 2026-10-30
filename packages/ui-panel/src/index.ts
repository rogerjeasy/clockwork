// Consumed by the preview harness, which renders the real panel with a fake platform.
export { App } from './App';
export { PANEL_COPY } from './copy';
// Dialogs, so the preview can check them at every width; the panel lazy-loads them.
export { default as RecordDecisionDialog } from './features/board/dialogs/RecordDecisionDialog';
export { default as ExtendDialog } from './features/board/dialogs/ExtendDialog';
