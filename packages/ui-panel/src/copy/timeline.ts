// The obligation timeline (spec D6) loads after the board, so its copy does too.
/** Timeline copy for the Clocks tab (DESIGN.md S2, §7). */
export const TIMELINE_COPY = {
  label: 'Timeline',
  marker: {
    awareness: 'Awareness',
    decision: 'First decision',
    now: 'Now',
    sign: 'Earliest sign',
  },
  markerAt: (what: string, at: string) => `${what} · ${at}`,
  start: (at: string) => `Range starts ${at}`,
  end: (at: string) => `Range ends ${at}`,
  bar: (p: {
    title: string;
    entity: string;
    due: string;
    state: string;
    ifNotifiable: boolean;
    later: boolean;
    earlier: boolean;
  }) =>
    `${p.title}, ${p.entity}, due ${p.due}${p.ifNotifiable ? ' if notifiable' : ''}, ${p.state}${p.later ? ', later than shown' : ''}${p.earlier ? ', earlier than shown' : ''}`,
  later: 'later',
  earlier: 'earlier',
  noDeadline: 'No deadline running yet',
  ghostToggle: 'Show if awareness was at the earliest sign',
  ghostDue: (at: string) => `If aware at the earliest sign: due ${at}`,
} as const;
