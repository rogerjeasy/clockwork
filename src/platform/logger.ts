import { AppError, UpstreamUnavailable } from './errors';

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
  // The product API a refusal came from, without its query: `PUT /wiki/rest/api/content/{id}/…`.
  'operation',
  // A demo job's step id, such as `organizations`.
  'step',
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

/** Error fields safe to log: names and HTTP status only, never messages or bodies. */
export function errorFields(error: unknown): LogFields {
  const name = error instanceof Error ? error.name : 'unknown';
  // The cause's name tells a schema mismatch (ZodError) from a refusal.
  const cause =
    error instanceof Error && error.cause instanceof Error ? `:${error.cause.name}` : '';
  // A platform client's own error code (Forge events' InternalServerError
  // carries one) names the refusal without its message.
  const code =
    error instanceof Error
      ? (error.cause as { errorCode?: unknown } | undefined)?.errorCode
      : undefined;
  return {
    errorCode: error instanceof AppError ? error.code : 'INTERNAL',
    errorName: `${name}${cause}`,
    ...(error instanceof UpstreamUnavailable &&
      error.status !== undefined && { status: error.status }),
    ...((typeof code === 'string' || typeof code === 'number') && { upstreamCode: code }),
  };
}
