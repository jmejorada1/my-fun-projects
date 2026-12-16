import {
  type Category,
  type EntryData,
  type Setting,
  type Severity,
  type Source,
  localDateTime,
  localIsoString,
  serializeEntry,
} from '../../diary/diary-schema';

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
}

export type PeopleField = 'involvedIds' | 'witnessIds';

export interface EntryFormErrors {
  personId?: string;
  bodyText?: string;
  occurredAt?: string;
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
  };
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
