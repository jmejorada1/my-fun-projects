/**
 * The diary's `post.data` contract (spec §4.4). Plain TypeScript with no
 * framework, so another client can reuse it. Reads are tolerant: invalid
 * optional values are dropped. Writes are strict: they throw DiaryDataError.
 */

export const SCHEMA_VERSION = 1;

export const SETTINGS = {
  meeting: 'Meeting',
  'code-review': 'Code review',
  chat: 'Chat',
  email: 'Email',
  'in-person': 'In person',
  'phone-call': 'Phone call',
  'text-message': 'Text message',
  'social-media': 'Social media',
  'family-event': 'Family event',
  other: 'Other',
} as const;
export type Setting = keyof typeof SETTINGS;

export const CATEGORIES = {
  devalued: 'Work or contribution dismissed or devalued',
  'ganged-up': 'People teamed up to discredit me or my work',
  hostile: 'Hostile, aggressive or demeaning',
  inconsistent: 'Inconsistent behavior or standards',
  disrespected: 'Mistreated or disrespected',
  overlooked: 'Overlooked or excluded',
  unappreciated: 'Unappreciated, effort dismissed',
  gossip: 'Gossip, or talking behind someone’s back',
  distant: 'Distant or withdrawn',
  positive: 'A fair or positive interaction',
} as const;
export type Category = keyof typeof CATEGORIES;

export const SOURCES = {
  firsthand: 'Firsthand: I saw or heard it',
  secondhand: 'Secondhand: someone told me',
  written: 'Written: a message, email or document',
} as const;
export type Source = keyof typeof SOURCES;

export const SEVERITIES = [1, 2, 3, 4, 5] as const;
export type Severity = (typeof SEVERITIES)[number];

export interface EntryData {
  schemaVersion: typeof SCHEMA_VERSION;
  kind: 'entry';
  /** ISO 8601 with the local offset, e.g. 2026-11-20T14:30:00-05:00. */
  occurredAt: string;
  setting?: Setting;
  categories: Category[];
  severity?: Severity;
  source?: Source;
  /** Who told me, for a secondhand entry. */
  toldById?: number | null;
  involvedIds: number[];
  witnessIds: number[];
  quotes: string[];
  actionableFeedback?: boolean;
  impact?: string;
  feelings?: string;
}

/** What the entry form collects. Only occurredAt is required here; the API requires bodyText. */
export type EntryInput = Partial<Omit<EntryData, 'schemaVersion' | 'kind' | 'occurredAt'>> & {
  occurredAt: string;
};

/**
 * `other` is a kind this version doesn't know (ignored, so later kinds such
 * as responses don't break it). `unreadable` is an entry it can't trust: no
 * data, a different schemaVersion, or no valid occurredAt.
 */
export type ParsedData =
  { status: 'entry'; entry: EntryData } | { status: 'other' } | { status: 'unreadable' };

export class DiaryDataError extends Error {}

export function parseData(data: unknown): ParsedData {
  if (!isRecord(data) || typeof data['kind'] !== 'string') {
    return { status: 'unreadable' };
  }
  if (data['kind'] !== 'entry') {
    return { status: 'other' };
  }
  if (data['schemaVersion'] !== SCHEMA_VERSION || !isDate(data['occurredAt'])) {
    return { status: 'unreadable' };
  }
  return { status: 'entry', entry: readEntry(data, data['occurredAt'] as string) };
}

export function serializeEntry(input: EntryInput): EntryData {
  if (!isDate(input.occurredAt)) {
    throw new DiaryDataError('When it happened must be a valid date and time.');
  }
  check(input.setting === undefined || input.setting in SETTINGS, 'Unknown setting.');
  check(
    (input.categories ?? []).every((c) => c in CATEGORIES),
    'Unknown category.',
  );
  check(input.severity === undefined || isSeverity(input.severity), 'Severity must be 1 to 5.');
  check(input.source === undefined || input.source in SOURCES, 'Unknown source.');
  const ids = [...(input.involvedIds ?? []), ...(input.witnessIds ?? []), input.toldById ?? 0];
  check(ids.every(Number.isInteger), 'People must be referenced by ID.');

  const entry: EntryData = {
    schemaVersion: SCHEMA_VERSION,
    kind: 'entry',
    occurredAt: input.occurredAt,
    categories: unique(input.categories ?? []),
    involvedIds: unique(input.involvedIds ?? []),
    witnessIds: unique(input.witnessIds ?? []),
    quotes: (input.quotes ?? []).map((q) => q.trim()).filter(Boolean),
  };
  return withOptionalFields(entry, {
    setting: input.setting,
    severity: input.severity,
    source: input.source,
    toldById: input.source === 'secondhand' ? (input.toldById ?? undefined) : undefined,
    actionableFeedback: input.actionableFeedback,
    impact: input.impact?.trim() || undefined,
    feelings: input.feelings?.trim() || undefined,
  });
}

/** ISO 8601 with the local offset, as `occurredAt` stores it. */
export function localIsoString(date: Date): string {
  const offset = -date.getTimezoneOffset();
  const sign = offset >= 0 ? '+' : '-';
  const abs = Math.abs(offset);
  return `${localDateTime(date)}:${pad(date.getSeconds())}${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}

/** The `YYYY-MM-DDTHH:mm` a datetime-local input uses, in local time. */
export function localDateTime(date: Date): string {
  return `${localDate(date)}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** The local calendar date, `YYYY-MM-DD`. */
export function localDate(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function readEntry(data: Record<string, unknown>, occurredAt: string): EntryData {
  const entry: EntryData = {
    schemaVersion: SCHEMA_VERSION,
    kind: 'entry',
    occurredAt,
    categories: unique(strings(data['categories']).filter((c): c is Category => c in CATEGORIES)),
    involvedIds: ids(data['involvedIds']),
    witnessIds: ids(data['witnessIds']),
    quotes: strings(data['quotes']),
  };
  const setting = data['setting'];
  const source = data['source'];
  return withOptionalFields(entry, {
    setting: typeof setting === 'string' && setting in SETTINGS ? (setting as Setting) : undefined,
    severity: isSeverity(data['severity']) ? data['severity'] : undefined,
    source: typeof source === 'string' && source in SOURCES ? (source as Source) : undefined,
    toldById: Number.isInteger(data['toldById']) ? (data['toldById'] as number) : undefined,
    actionableFeedback:
      typeof data['actionableFeedback'] === 'boolean' ? data['actionableFeedback'] : undefined,
    impact: typeof data['impact'] === 'string' ? data['impact'] : undefined,
    feelings: typeof data['feelings'] === 'string' ? data['feelings'] : undefined,
  });
}

/** Adds only the fields that have a value, so absent stays absent. */
function withOptionalFields(entry: EntryData, optional: Partial<EntryData>): EntryData {
  const defined = Object.entries(optional).filter(([, value]) => value !== undefined);
  return { ...entry, ...Object.fromEntries(defined) };
}

function check(condition: boolean, message: string): void {
  if (!condition) {
    throw new DiaryDataError(message);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isDate(value: unknown): boolean {
  return typeof value === 'string' && value !== '' && !Number.isNaN(Date.parse(value));
}

function isSeverity(value: unknown): value is Severity {
  return SEVERITIES.includes(value as Severity);
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
}

function ids(value: unknown): number[] {
  return Array.isArray(value) ? unique(value.filter((v): v is number => Number.isInteger(v))) : [];
}

function unique<T>(values: T[]): T[] {
  return [...new Set(values)];
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}
