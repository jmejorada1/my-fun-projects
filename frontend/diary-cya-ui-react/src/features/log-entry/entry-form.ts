import {
  type Category,
  type EntryData,
  type ResponseData,
  type Setting,
  type Severity,
  type Source,
  localDateTime,
  localIsoString,
  serializeEntry,
  serializeResponse,
} from '../../diary/diary-schema';
import type { DiaryEntry } from '../../diary/timeline';
import { NO_TAGS, type TagSelection } from '../../shared/tag-picker';

/** What the log entry form holds, in the shapes its inputs use. */
export interface EntryForm {
  personId: number | null;
  bodyText: string;
  /** A datetime-local value, `YYYY-MM-DDTHH:mm`. */
  occurredAt: string;
  setting: Setting | null;
  categories: Category[];
  severity: Severity | null;
  source: Source | null;
  toldById: number | null;
  involvedIds: number[];
  witnessIds: number[];
  /** One quote per line. */
  quotes: string;
  actionableFeedback: boolean | null;
  impact: string;
  feelings: string;
  /** "My response", for a new entry: saved as its first response. */
  response: { bodyText: string; tags: TagSelection };
}

export type PeopleField = 'involvedIds' | 'witnessIds';

export interface EntryFormErrors {
  personId?: string;
  bodyText?: string;
  occurredAt?: string;
  responseText?: string;
}

export function newEntryForm(now: Date): EntryForm {
  return {
    personId: null,
    bodyText: '',
    occurredAt: localDateTime(now),
    setting: null,
    categories: [],
    severity: null,
    source: null,
    toldById: null,
    involvedIds: [],
    witnessIds: [],
    quotes: '',
    actionableFeedback: null,
    impact: '',
    feelings: '',
    response: NO_RESPONSE,
  };
}

const NO_RESPONSE = { bodyText: '', tags: NO_TAGS };

/** A saved entry in the form's shapes, for editing it. */
export function editEntryForm(entry: DiaryEntry): EntryForm {
  const { data } = entry;
  return {
    personId: entry.personId,
    bodyText: entry.bodyText,
    occurredAt: localDateTime(new Date(data.occurredAt)),
    setting: data.setting ?? null,
    categories: data.categories,
    severity: data.severity ?? null,
    source: data.source ?? null,
    toldById: data.toldById ?? null,
    involvedIds: data.involvedIds,
    witnessIds: data.witnessIds,
    quotes: data.quotes.join('\n'),
    actionableFeedback: data.actionableFeedback ?? null,
    impact: data.impact ?? '',
    feelings: data.feelings ?? '',
    response: NO_RESPONSE,
  };
}

/** Whether any "More details" field is filled in, so editing opens that section. */
export function hasMoreDetails(form: EntryForm): boolean {
  return Boolean(
    form.setting ||
    form.categories.length ||
    form.severity ||
    form.source ||
    form.involvedIds.length ||
    form.witnessIds.length ||
    form.quotes.trim() ||
    form.actionableFeedback !== null,
  );
}

/** Whether any "Effect on me" field is filled in. */
export function hasEffect(form: EntryForm): boolean {
  return Boolean(form.impact.trim() || form.feelings.trim());
}

/** Quick capture: only who, what happened and when are required (A4). */
export function validateEntryForm(form: EntryForm): EntryFormErrors {
  const errors: EntryFormErrors = {};
  if (form.personId === null) {
    errors.personId = 'Pick the person this entry is about.';
  }
  if (form.bodyText.trim() === '') {
    errors.bodyText = 'Describe what happened.';
  }
  if (form.occurredAt === '') {
    errors.occurredAt = 'Enter when it happened.';
  }
  if (form.response.bodyText.trim() === '' && form.response.tags.tags.length > 0) {
    errors.responseText = 'Describe what you did, or remove its tags.';
  }
  return errors;
}

/** The entry's `post.data`. Throws DiaryDataError for a value the schema rejects. */
export function toEntryData(form: EntryForm): EntryData {
  return serializeEntry({
    occurredAt: localIsoString(new Date(form.occurredAt)),
    setting: form.setting ?? undefined,
    categories: form.categories,
    severity: form.severity ?? undefined,
    source: form.source ?? undefined,
    toldById: form.toldById,
    involvedIds: form.involvedIds,
    witnessIds: form.witnessIds,
    quotes: form.quotes.split('\n'),
    actionableFeedback: form.actionableFeedback ?? undefined,
    impact: form.impact,
    feelings: form.feelings,
  });
}

/**
 * "My response" as the entry's first response, or null when it's empty. It
 * takes the entry's "when": logged with the incident, it most likely
 * happened then, and it can be edited later.
 */
export function firstResponseData(form: EntryForm): ResponseData | null {
  const { bodyText, tags } = form.response;
  if (bodyText.trim() === '' && tags.tags.length === 0) {
    return null;
  }
  return serializeResponse({
    occurredAt: localIsoString(new Date(form.occurredAt)),
    tags: tags.tags,
    tagGroups: tags.tagGroups,
  });
}

/**
 * The edited entry's whole `post.data`. The input holds minutes only, so an
 * untouched "when" keeps its saved value: re-serializing it could drop
 * seconds or change the offset, and record an edit nobody made.
 */
export function editedEntryData(form: EntryForm, entry: DiaryEntry): EntryData {
  const data = toEntryData(form);
  const untouched = form.occurredAt === localDateTime(new Date(entry.data.occurredAt));
  return untouched ? { ...data, occurredAt: entry.data.occurredAt } : data;
}

/** Everyone already on the entry, so a picker doesn't offer them twice. */
export function peopleOnForm(form: EntryForm): number[] {
  const toldBy = form.source === 'secondhand' ? form.toldById : null;
  return [form.personId, toldBy, ...form.involvedIds, ...form.witnessIds].filter(
    (id): id is number => id !== null,
  );
}

export function toggleCategory(form: EntryForm, category: Category, checked: boolean): Category[] {
  const others = form.categories.filter((c) => c !== category);
  return checked ? [...others, category] : others;
}
