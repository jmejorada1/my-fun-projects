/**
 * A response's fields as display text, in the order screens show them, for
 * the entry detail and for comparing two versions. Plain TypeScript.
 */
import { OUTCOMES, RESPONSE_STATUSES, type ResponseData } from './diary-schema';
import type { DisplayField } from './entry-fields';
import { formatDateTime } from './entry-fields';
import { groupLabel, responseTags } from './tags';

export type ResponseFieldKey =
  'bodyText' | 'occurredAt' | 'tags' | 'status' | 'reportedTo' | 'outcome' | 'nextTime';

export interface ResponseField extends DisplayField {
  key: ResponseFieldKey;
}

/** What a version of a response holds: the reply's text and its data. */
export interface ResponseContent {
  bodyText: string;
  data: ResponseData;
}

/** Every field, set or not, always in the same order, so two versions line up. */
export function allResponseFields({ bodyText, data }: ResponseContent): ResponseField[] {
  const tags = responseTags(data).map(({ tag, group }) => `${tag} (${groupLabel(group)})`);
  const fields: [ResponseFieldKey, string, string[]][] = [
    ['bodyText', 'What I did', [bodyText]],
    ['occurredAt', 'When I did it', [formatDateTime(data.occurredAt)]],
    ['tags', 'Tags', tags],
    ['status', 'Status', data.status ? [RESPONSE_STATUSES[data.status]] : []],
    ['reportedTo', 'Reported or escalated to', data.reportedTo ? [data.reportedTo] : []],
    ['outcome', 'Outcome', data.outcome ? [OUTCOMES[data.outcome]] : []],
    ['nextTime', 'Next time', data.nextTime ? [data.nextTime] : []],
  ];
  return fields.map(([key, label, values]) => ({ key, label, values }));
}

/** Only the fields that are set. */
export function responseFields(content: ResponseContent): ResponseField[] {
  return allResponseFields(content).filter((f) => f.values.length > 0);
}
