/**
 * An entry's fields as display text, in the order screens show them. The
 * entry detail lists them, the timeline card shows some, and history
 * compares two versions field by field. Plain TypeScript, no framework.
 */
import { CATEGORIES, type EntryData, SETTINGS, SOURCES } from './diary-schema';

export type EntryFieldKey =
  | 'bodyText'
  | 'occurredAt'
  | 'setting'
  | 'categories'
  | 'severity'
  | 'source'
  | 'involvedIds'
  | 'witnessIds'
  | 'quotes'
  | 'actionableFeedback'
  | 'impact'
  | 'feelings';

/** A field as display text. `values` is empty when the field isn't set. */
export interface DisplayField {
  key: string;
  label: string;
  values: string[];
}

export interface EntryField extends DisplayField {
  key: EntryFieldKey;
}

/** What a version of an entry holds: the post's text and its data. */
export interface EntryContent {
  bodyText: string;
  data: EntryData;
}

/** Turns a person's ID into the name to show. */
export type NameOf = (id: number) => string;

/** Every field, set or not, always in the same order, so two versions line up. */
export function allEntryFields({ bodyText, data }: EntryContent, name: NameOf): EntryField[] {
  const toldBy = data.toldById ? ` (told by ${name(data.toldById)})` : '';
  const fields: [EntryFieldKey, string, string[]][] = [
    ['bodyText', 'What happened', [bodyText]],
    ['occurredAt', 'When it happened', [formatDateTime(data.occurredAt)]],
    ['setting', 'Setting', data.setting ? [SETTINGS[data.setting]] : []],
    ['categories', 'Categories', data.categories.map((c) => CATEGORIES[c])],
    ['severity', 'Severity', data.severity ? [`${data.severity}/5`] : []],
    ['source', 'How I know', data.source ? [SOURCES[data.source] + toldBy] : []],
    ['involvedIds', 'Others involved', joined(data.involvedIds.map(name))],
    ['witnessIds', 'Witnesses', joined(data.witnessIds.map(name))],
    ['quotes', 'Exact words', data.quotes.map((q) => `“${q}”`)],
    ['actionableFeedback', 'Actionable or positive feedback given', yesNo(data.actionableFeedback)],
    ['impact', 'Impact', data.impact ? [data.impact] : []],
    ['feelings', 'How it made me feel', data.feelings ? [data.feelings] : []],
  ];
  return fields.map(([key, label, values]) => ({ key, label, values }));
}

/** Only the fields that are set. */
export function entryFields(content: EntryContent, name: NameOf): EntryField[] {
  return allEntryFields(content, name).filter((f) => f.values.length > 0);
}

export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

function joined(names: string[]): string[] {
  return names.length > 0 ? [names.join(', ')] : [];
}

function yesNo(value: boolean | undefined): string[] {
  return value === undefined ? [] : [value ? 'Yes' : 'No'];
}
