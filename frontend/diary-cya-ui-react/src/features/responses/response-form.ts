import {
  MAX_NEXT_TIME_LENGTH,
  type Outcome,
  type ResponseData,
  type ResponseStatus,
  localDateTime,
  localIsoString,
  serializeResponse,
} from '../../diary/diary-schema';
import { type DiaryResponse, namesWhoItWentTo } from '../../diary/responses';
import { NO_TAGS, type TagSelection } from '../../shared/tag-picker';

/** What the response form holds, in the shapes its inputs use. */
export interface ResponseForm {
  bodyText: string;
  /** A datetime-local value, `YYYY-MM-DDTHH:mm`. */
  occurredAt: string;
  tags: TagSelection;
  status: ResponseStatus | null;
  reportedTo: string;
  outcome: Outcome | null;
  nextTime: string;
}

export interface ResponseFormErrors {
  bodyText?: string;
  occurredAt?: string;
  nextTime?: string;
}

export function newResponseForm(now: Date): ResponseForm {
  return {
    bodyText: '',
    occurredAt: localDateTime(now),
    tags: NO_TAGS,
    status: null,
    reportedTo: '',
    outcome: null,
    nextTime: '',
  };
}

/** A saved response in the form's shapes, for editing it. */
export function editResponseForm(response: DiaryResponse): ResponseForm {
  const { data } = response;
  return {
    bodyText: response.bodyText,
    occurredAt: localDateTime(new Date(data.occurredAt)),
    tags: { tags: data.tags, tagGroups: data.tagGroups },
    status: data.status ?? null,
    reportedTo: data.reportedTo ?? '',
    outcome: data.outcome ?? null,
    nextTime: data.nextTime ?? '',
  };
}

export function validateResponseForm(form: ResponseForm): ResponseFormErrors {
  const errors: ResponseFormErrors = {};
  if (form.bodyText.trim() === '') {
    errors.bodyText = 'Describe what you did or said.';
  }
  if (form.occurredAt === '') {
    errors.occurredAt = 'Enter when you did it.';
  }
  if (form.nextTime.trim().length > MAX_NEXT_TIME_LENGTH) {
    errors.nextTime = `Keep it to ${MAX_NEXT_TIME_LENGTH} characters.`;
  }
  return errors;
}

/** The response's `post.data`. Throws DiaryDataError for a value the schema rejects. */
export function toResponseData(form: ResponseForm): ResponseData {
  return serializeResponse({
    occurredAt: localIsoString(new Date(form.occurredAt)),
    tags: form.tags.tags,
    tagGroups: form.tags.tagGroups,
    status: form.status ?? undefined,
    reportedTo: namesWhoItWentTo(form.status) ? form.reportedTo : undefined,
    outcome: form.outcome ?? undefined,
    nextTime: form.nextTime,
  });
}

/**
 * The edited response's whole `post.data`. As for entries, an untouched
 * "when" keeps its saved value, so it doesn't record an edit nobody made.
 */
export function editedResponseData(form: ResponseForm, response: DiaryResponse): ResponseData {
  const data = toResponseData(form);
  const untouched = form.occurredAt === localDateTime(new Date(response.data.occurredAt));
  return untouched ? { ...data, occurredAt: response.data.occurredAt } : data;
}
