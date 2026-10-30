import { describe, expect, it } from 'vitest';
import { STATE_PRESENTATION } from './statePresentation';

describe('STATE_PRESENTATION', () => {
  it('holds a renderable icon component for every state, whatever the CommonJS interop mode', () => {
    for (const presentation of Object.values(STATE_PRESENTATION)) {
      expect(typeof presentation.Icon).toBe('function');
    }
  });
});
