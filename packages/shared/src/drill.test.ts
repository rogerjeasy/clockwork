import { describe, expect, it } from 'vitest';
import { DRILL_COPY, drillSpan } from './drill';

describe('drillSpan', () => {
  it('words a span at the precision a report needs', () => {
    expect(drillSpan(44 * 60_000)).toBe('44 min');
    expect(drillSpan(3 * 3_600_000 + 5 * 60_000)).toBe('3 h 05 min');
    expect(drillSpan(52 * 3_600_000)).toBe('2 d 4 h');
  });
});

describe('DRILL_COPY', () => {
  it('words obligations and escalations', () => {
    const R = DRILL_COPY.report;
    expect(R.obligationLine('Met', 'a', 'b')).toBe('Met · due a · filed b');
    expect(R.obligationLine('Still open', null, null)).toBe('Still open · no deadline');
    expect(R.escalationLine('DORA · Initial', 0.75, 't')).toBe(
      't · DORA · Initial: 75 % of the time used',
    );
    expect(R.escalationLine('DORA · Initial', 1, 't')).toBe('t · DORA · Initial: deadline reached');
    expect(R.approvalsValue(1, 'x', 'y')).toBe('1 approval, x on average, y at most');
    expect(R.approvalsValue(2, 'x', 'y')).toBe('2 approvals, x on average, y at most');
    expect(R.title('INC-9')).toBe('DRILL report · INC-9');
    expect(DRILL_COPY.compression(60)).toBe('60× real time');
  });
});
