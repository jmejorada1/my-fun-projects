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

/** Where an incident stands, set on a response (A7). */
export const RESPONSE_STATUSES = {
  reported: 'Reported',
  escalated: 'Escalated',
  resolved: 'Resolved',
} as const;
export type ResponseStatus = keyof typeof RESPONSE_STATUSES;

/** How one response went (R9). */
export const OUTCOMES = {
  helped: 'Helped',
  'no-change': 'No change',
  'made-worse': 'Made it worse',
} as const;
export type Outcome = keyof typeof OUTCOMES;

/** The groups every diary has. The user can add more, named like tags (spec Q19). */
export const BUILT_IN_GROUPS = {
  positive: 'Positive',
  negative: 'Negative',
  neutral: 'Neutral',
} as const;
export type BuiltInGroup = keyof typeof BUILT_IN_GROUPS;

/** The starter tags and their fixed groups. Any other tag's group is saved in `tagGroups`. */
export const STARTER_TAGS: Readonly<Record<string, 'positive' | 'negative'>> = {
  courage: 'positive',
  forgiveness: 'positive',
  'hard-work': 'positive',
  honesty: 'positive',
  love: 'positive',
  patience: 'positive',
  respect: 'positive',
  sacrifice: 'positive',
  anger: 'negative',
  arrogance: 'negative',
  avoidance: 'negative',
  blame: 'negative',
  deception: 'negative',
  defensiveness: 'negative',
  fear: 'negative',
  hate: 'negative',
  resentment: 'negative',
  revenge: 'negative',
};

export const MAX_TAGS = 10;
export const MAX_TAG_LENGTH = 32;
export const MAX_NEXT_TIME_LENGTH = 1000;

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

/** A response: something I did or how I reacted (spec §4.4, D5). */
export interface ResponseData {
  schemaVersion: typeof SCHEMA_VERSION;
  kind: 'response';
  occurredAt: string;
  tags: string[];
  /** The group of each tag that isn't a starter tag, by tag. */
  tagGroups: Record<string, string>;
  status?: ResponseStatus;
  /** Who I reported or escalated it to. */
  reportedTo?: string;
  outcome?: Outcome;
  /** What I'd do differently next time. */
  nextTime?: string;
}

export type ResponseInput = Partial<Omit<ResponseData, 'schemaVersion' | 'kind' | 'occurredAt'>> & {
  occurredAt: string;
};

/**
 * `other` is a kind this version doesn't know (ignored, so later kinds don't
 * break it). `unreadable` is an entry or response it can't trust: no data, a
 * different schemaVersion, or no valid occurredAt.
 */
export type ParsedData =
  | { status: 'entry'; entry: EntryData }
  | { status: 'response'; response: ResponseData }
  | { status: 'other' }
  | { status: 'unreadable' };

export class DiaryDataError extends Error {}

export function parseData(data: unknown): ParsedData {
  if (!isRecord(data) || typeof data['kind'] !== 'string') {
    return { status: 'unreadable' };
  }
  const kind = data['kind'];
  if (kind !== 'entry' && kind !== 'response') {
    return { status: 'other' };
  }
  if (data['schemaVersion'] !== SCHEMA_VERSION || !isDate(data['occurredAt'])) {
    return { status: 'unreadable' };
  }
  const occurredAt = data['occurredAt'] as string;
  return kind === 'entry'
    ? { status: 'entry', entry: readEntry(data, occurredAt) }
    : { status: 'response', response: readResponse(data, occurredAt) };
}

/**
 * A typed tag or group name as stored: lowercase, spaces become hyphens,
 * anything but letters, digits and hyphens is dropped, at most 32
 * characters. "Hard work!" becomes `hard-work`.
 */
export function normalizeTag(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^\p{L}\p{N}-]/gu, '')
    .replace(/-+/g, '-')
    .replace(/^-/, '')
    .slice(0, MAX_TAG_LENGTH)
    .replace(/-$/, '');
}

/** A tag's group: a starter tag's own, else the one saved with it, else neutral. */
export function tagGroupOf(tag: string, tagGroups: Readonly<Record<string, string>>): string {
  return (
    ownValue(STARTER_TAGS, tag) ?? ownValue(tagGroups, tag) ?? ('neutral' satisfies BuiltInGroup)
  );
}

export function isStarterTag(tag: string): boolean {
  return ownValue(STARTER_TAGS, tag) !== undefined;
}

export function serializeResponse(input: ResponseInput): ResponseData {
  if (!isDate(input.occurredAt)) {
    throw new DiaryDataError('When I did it must be a valid date and time.');
  }
  check(input.status === undefined || isOwnKey(RESPONSE_STATUSES, input.status), 'Unknown status.');
  check(input.outcome === undefined || isOwnKey(OUTCOMES, input.outcome), 'Unknown outcome.');
  const nextTime = input.nextTime?.trim() || undefined;
  check(
    (nextTime?.length ?? 0) <= MAX_NEXT_TIME_LENGTH,
    `“Next time” can be at most ${MAX_NEXT_TIME_LENGTH} characters.`,
  );
  const tags = unique((input.tags ?? []).map(normalizeTag).filter(Boolean));
  check(tags.length <= MAX_TAGS, `A response can have at most ${MAX_TAGS} tags.`);

  const response: ResponseData = {
    schemaVersion: SCHEMA_VERSION,
    kind: 'response',
    occurredAt: input.occurredAt,
    tags,
    tagGroups: addedTagGroups(tags, input.tagGroups ?? {}),
  };
  return withOptionalFields(response, {
    status: input.status,
    reportedTo: input.reportedTo?.trim() || undefined,
    outcome: input.outcome,
    nextTime,
  });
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

function readResponse(data: Record<string, unknown>, occurredAt: string): ResponseData {
  const tags = unique(strings(data['tags']).filter(Boolean));
  const saved = isRecord(data['tagGroups']) ? data['tagGroups'] : {};
  const tagGroups = Object.fromEntries(
    Object.entries(saved).filter(
      (pair): pair is [string, string] => typeof pair[1] === 'string' && pair[1] !== '',
    ),
  );
  const response: ResponseData = {
    schemaVersion: SCHEMA_VERSION,
    kind: 'response',
    occurredAt,
    tags,
    tagGroups: addedTagGroups(tags, tagGroups),
  };
  const status = data['status'];
  const outcome = data['outcome'];
  return withOptionalFields(response, {
    status: typeof status === 'string' && isOwnKey(RESPONSE_STATUSES, status) ? status : undefined,
    reportedTo: typeof data['reportedTo'] === 'string' ? data['reportedTo'] : undefined,
    outcome: typeof outcome === 'string' && isOwnKey(OUTCOMES, outcome) ? outcome : undefined,
    nextTime: typeof data['nextTime'] === 'string' ? data['nextTime'] : undefined,
  });
}

/** The group of each of the tags that isn't a starter tag, normalized; neutral when none was given. */
function addedTagGroups(
  tags: string[],
  given: Readonly<Record<string, string>>,
): Record<string, string> {
  const added = tags.filter((tag) => !isStarterTag(tag));
  return Object.fromEntries(
    added.map((tag) => [tag, normalizeTag(ownValue(given, tag) ?? '') || 'neutral']),
  );
}

/** Adds only the fields that have a value, so absent stays absent. */
function withOptionalFields<T extends object>(base: T, optional: Partial<T>): T {
  const defined = Object.entries(optional).filter(([, value]) => value !== undefined);
  return { ...base, ...Object.fromEntries(defined) };
}

/** A record lookup that ignores inherited keys, so a tag named `constructor` is just a tag. */
function ownValue<V>(record: Readonly<Record<string, V>>, key: string): V | undefined {
  return Object.hasOwn(record, key) ? record[key] : undefined;
}

function isOwnKey<K extends string>(record: Readonly<Record<K, unknown>>, key: string): key is K {
  return Object.hasOwn(record, key);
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
