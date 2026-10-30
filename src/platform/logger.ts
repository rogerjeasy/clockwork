// Only these fields are ever written. Anything else is dropped, so incident
// text, draft content and personal data cannot reach Forge logs by accident.
const ALLOWED_FIELDS = [
  'component',
  'handler',
  'requestId',
  'issueKey',
  'durationMs',
  'outcome',
  'errorCode',
  'errorName',
  'stack',
  'status',
  'upstreamCode',
  'attempt',
  // Counts from the scheduled tick.
  'incidents',
  'escalated',
] as const;

type Field = (typeof ALLOWED_FIELDS)[number];
export type LogFields = Partial<Record<Field, string | number>>;

export interface Logger {
  info(event: string, fields?: LogFields): void;
  warn(event: string, fields?: LogFields): void;
  error(event: string, fields?: LogFields): void;
}

type Sink = Pick<Console, 'log' | 'warn' | 'error'>;

function pick(fields: LogFields): LogFields {
  const kept: LogFields = {};
  for (const key of ALLOWED_FIELDS) {
    const value: unknown = fields[key];
    if (typeof value === 'string' || typeof value === 'number') kept[key] = value;
  }
  return kept;
}

/** JSON-lines logger; Forge collects console output per invocation. */
export function createLogger(sink: Sink = console): Logger {
  const write = (level: 'info' | 'warn' | 'error', event: string, fields: LogFields = {}) => {
    const line = JSON.stringify({ level, event, ...pick(fields) });
    if (level === 'info') sink.log(line);
    else sink[level](line);
  };
  return {
    info: (event, fields) => {
      write('info', event, fields);
    },
    warn: (event, fields) => {
      write('warn', event, fields);
    },
    error: (event, fields) => {
      write('error', event, fields);
    },
  };
}
