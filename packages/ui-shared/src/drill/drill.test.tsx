import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useNow } from '../api/useNow';
import { createFakePlatform } from '../testing/fakePlatform';
import { renderWithPlatform } from '../testing/render';
import { DrillBanner, DrillLozenge } from './DrillMarks';
import { DrillTime } from './DrillTime';

const DRILL = {
  id: 'drill-1',
  scenarioTitle: 'DORA payments outage',
  startedAt: '2026-11-14T01:00:00.000Z',
  compression: 60,
  stopsAt: '2026-11-14T02:30:00.000Z',
  ended: false,
};

function Now() {
  return <span>{new Date(useNow()).toISOString()}</span>;
}

describe('DrillTime (F10)', () => {
  it('runs what it wraps on the drill’s virtual clock', () => {
    const platform = createFakePlatform({ now: Date.parse('2026-11-14T01:10:00.000Z') });
    renderWithPlatform(
      <DrillTime drill={DRILL}>
        <Now />
      </DrillTime>,
      platform,
    );
    // 10 real minutes at 60× is 10 virtual hours.
    expect(screen.getByText('2026-11-14T11:00:00.000Z')).toBeInTheDocument();
  });

  it('leaves a real incident on real time', () => {
    const platform = createFakePlatform({ now: Date.parse('2026-11-14T01:10:00.000Z') });
    renderWithPlatform(
      <DrillTime drill={undefined}>
        <Now />
      </DrillTime>,
      platform,
    );
    expect(screen.getByText('2026-11-14T01:10:00.000Z')).toBeInTheDocument();
  });
});

describe('drill marks', () => {
  it('says the incident is a drill, how fast it runs and when it stops', () => {
    renderWithPlatform(<DrillBanner drill={DRILL} zone="UTC" />);
    expect(screen.getByText('DRILL · DORA payments outage')).toBeInTheDocument();
    expect(screen.getByText(/run at 60× real time; nothing here is owed/)).toBeInTheDocument();
    expect(screen.getByText('Stops at the latest: 2026-11-14 02:30 UTC')).toBeInTheDocument();
  });

  it('says an ended drill stands still and where its report is', () => {
    renderWithPlatform(<DrillBanner drill={{ ...DRILL, ended: true }} zone="UTC" />);
    expect(screen.getByText(/has ended: its clocks stand still/)).toBeInTheDocument();
    expect(screen.queryByText(/Stops at the latest/)).not.toBeInTheDocument();
  });

  it('marks a row DRILL', () => {
    renderWithPlatform(<DrillLozenge />);
    expect(screen.getByText('DRILL')).toBeInTheDocument();
  });
});
