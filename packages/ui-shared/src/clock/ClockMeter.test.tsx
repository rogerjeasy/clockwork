import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithPlatform } from '../testing/render';
import { ClockProgress, countdownText, filledSegments, shareSegments } from './ClockMeter';

const START = Date.parse('2026-11-14T01:00:00.000Z');
const DUE = '2026-11-14T05:00:00.000Z';
const at = (iso: string) => Date.parse(iso);

describe('countdownText', () => {
  it('says how long is left, how overdue, or where a soft target stands', () => {
    expect(
      countdownText({ dueAt: DUE, timing: 'running', now: at('2026-11-14T02:46:00.000Z') }),
    ).toBe('2h 14m left');
    expect(
      countdownText({ dueAt: DUE, timing: 'overdue', now: at('2026-11-14T07:14:00.000Z') }),
    ).toBe('Overdue by 2h 14m');
    expect(
      countdownText({ dueAt: DUE, timing: 'target', now: at('2026-11-14T04:00:00.000Z') }),
    ).toBe('Target in 1h 0m');
    expect(
      countdownText({ dueAt: DUE, timing: 'target_passed', now: at('2026-11-14T06:00:00.000Z') }),
    ).toBe('Target passed 1h 0m ago');
  });

  // An undecided obligation's backstop counts down only if the incident is
  // notifiable, so the qualifier is part of the time, not small print beside it.
  it('says a backstop is overdue, or has time left, only if notifiable', () => {
    expect(
      countdownText({
        dueAt: DUE,
        timing: 'overdue',
        now: at('2026-11-14T07:14:00.000Z'),
        ifNotifiable: true,
      }),
    ).toBe('Overdue if notifiable: 2h 14m');
    expect(
      countdownText({
        dueAt: DUE,
        timing: 'running',
        now: at('2026-11-14T02:46:00.000Z'),
        ifNotifiable: true,
      }),
    ).toBe('2h 14m left if notifiable');
    expect(
      countdownText({
        dueAt: DUE,
        timing: 'target',
        now: at('2026-11-14T04:00:00.000Z'),
        ifNotifiable: true,
      }),
    ).toBe('Target in 1h 0m');
  });
});

describe('shareSegments', () => {
  it('fills a share of ten, at least one for anything and none for nothing', () => {
    expect(shareSegments(0, 4)).toBe(0);
    expect(shareSegments(3, 0)).toBe(0);
    expect(shareSegments(1, 40)).toBe(1);
    expect(shareSegments(2, 4)).toBe(5);
    expect(shareSegments(5, 4)).toBe(10);
  });
});

describe('filledSegments', () => {
  it('fills one of ten segments per tenth of the clock elapsed, within bounds', () => {
    expect(filledSegments(START, at(DUE), START)).toBe(0);
    expect(filledSegments(START, at(DUE), at('2026-11-14T03:00:00.000Z'))).toBe(5);
    expect(filledSegments(START, at(DUE), at('2026-11-15T00:00:00.000Z'))).toBe(10);
    expect(filledSegments(START, START, START)).toBe(10);
  });
});

describe('ClockProgress', () => {
  it('exposes the elapsed share to assistive technology', () => {
    renderWithPlatform(
      <ClockProgress
        startedAt="2026-11-14T01:00:00.000Z"
        dueAt={DUE}
        tone="warning"
        now={at('2026-11-14T03:00:00.000Z')}
        label="DORA initial notification"
      />,
    );
    expect(screen.getByRole('progressbar', { name: 'DORA initial notification' })).toHaveAttribute(
      'aria-valuenow',
      '50',
    );
  });
});
