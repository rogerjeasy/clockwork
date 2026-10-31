import { describe, expect, it } from 'vitest';
import { SAMPLE_WALL } from '../testing/sampleWall';
import { contracts } from './registry';

const get = contracts['v1.wall.get'];

describe('v1.wall.get', () => {
  it('takes nothing: the project comes from the context, never the payload', () => {
    expect(get.input.safeParse({}).success).toBe(true);
    expect(get.input.safeParse({ projectKey: 'INC' }).success).toBe(false);
  });

  it('answers with the open obligations of the incidents the caller can open', () => {
    expect(get.output.safeParse(SAMPLE_WALL).success).toBe(true);
  });

  it('carries only what the wall shows of an obligation, not its derivation', () => {
    const parsed = get.output.parse({
      ...SAMPLE_WALL,
      incidents: SAMPLE_WALL.incidents.map((incident) => ({
        ...incident,
        obligations: incident.obligations.map((o) => ({ ...o, clocks: [], steps: [] })),
      })),
    });
    expect(parsed.incidents[0]?.obligations[0]).not.toHaveProperty('clocks');
  });

  it('says when the cap cut the list short', () => {
    const parsed = get.output.parse({ ...SAMPLE_WALL, truncated: true });
    expect(parsed).toMatchObject({ truncated: true, limit: 200 });
  });

  it('carries readiness items as text, so an item added later is not a new version', () => {
    const view = { ...SAMPLE_WALL, readiness: [{ item: 'roles', ok: false }] };
    expect(get.output.safeParse(view).success).toBe(true);
  });
});
