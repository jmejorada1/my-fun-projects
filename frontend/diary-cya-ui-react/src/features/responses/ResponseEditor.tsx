import { type FormEvent, type ReactNode, useState } from 'react';
import { messageOf } from '../../core/http';
import {
  DiaryDataError,
  MAX_NEXT_TIME_LENGTH,
  OUTCOMES,
  type Outcome,
  RESPONSE_STATUSES,
  type ResponseStatus,
} from '../../diary/diary-schema';
import { type DiaryResponse, namesWhoItWentTo } from '../../diary/responses';
import { TagPicker } from '../../shared/TagPicker';
import { Button } from '../../shared/ui/Button';
import { Field } from '../../shared/ui/Field';
import { Notice } from '../../shared/ui/Notice';
import styles from '../log-entry/EntryEditor.module.css';
import { type ResponseForm, validateResponseForm } from './response-form';

const STATUS_OPTIONS = Object.entries(RESPONSE_STATUSES) as [ResponseStatus, string][];
const OUTCOME_OPTIONS: [Outcome | null, string][] = [
  [null, 'Not set'],
  ...(Object.entries(OUTCOMES) as [Outcome, string][]),
];

interface ResponseEditorProps {
  initial: ResponseForm;
  /** Every loaded response, for the tag picker's suggestions. */
  responses: readonly DiaryResponse[];
  submitLabel: string;
  /** Saves the valid form. A rejection shows its message and keeps the form. */
  onSave: (form: ResponseForm) => Promise<void>;
  secondaryAction?: ReactNode;
}

/** The add and edit response form (spec §4.7, screen 4). */
export function ResponseEditor({
  initial,
  responses,
  submitLabel,
  onSave,
  secondaryAction,
}: ResponseEditorProps) {
  const [form, setForm] = useState(initial);
  const [showFieldErrors, setShowFieldErrors] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const errors = showFieldErrors ? validateResponseForm(form) : {};

  function update<K extends keyof ResponseForm>(field: K, value: ResponseForm[K]) {
    setForm((f) => ({ ...f, [field]: value }));
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    setShowFieldErrors(true);
    if (saving || Object.keys(validateResponseForm(form)).length > 0) {
      return;
    }
    setSaving(true);
    setErrorMessage(null);
    try {
      await onSave(form);
    } catch (err) {
      setErrorMessage(
        err instanceof DiaryDataError
          ? err.message
          : messageOf(err, 'Could not save the response.'),
      );
      setSaving(false);
    }
  }

  return (
    <form className={styles.form} onSubmit={save} noValidate>
      <fieldset className={styles.section}>
        <legend className={styles.sectionTitle}>What I did</legend>

        <Field label="What I did or said, as facts" error={errors.bodyText}>
          {(control) => (
            <textarea
              {...control}
              rows={4}
              value={form.bodyText}
              onChange={(e) => update('bodyText', e.target.value)}
            />
          )}
        </Field>

        <Field label="When I did it" error={errors.occurredAt}>
          {(control) => (
            <input
              {...control}
              type="datetime-local"
              className={styles.dateTime}
              value={form.occurredAt}
              onChange={(e) => update('occurredAt', e.target.value)}
            />
          )}
        </Field>

        <TagPicker value={form.tags} responses={responses} onChange={(t) => update('tags', t)} />

        <Field label="Status" hint="Where the incident stands after this.">
          {(control) => (
            <select
              {...control}
              value={form.status ?? ''}
              onChange={(e) => update('status', (e.target.value || null) as ResponseStatus | null)}
            >
              <option value="">Not set</option>
              {STATUS_OPTIONS.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          )}
        </Field>

        {namesWhoItWentTo(form.status) && (
          <Field label="Reported or escalated to">
            {(control) => (
              <input
                {...control}
                type="text"
                value={form.reportedTo}
                onChange={(e) => update('reportedTo', e.target.value)}
              />
            )}
          </Field>
        )}
      </fieldset>

      <fieldset className={styles.section}>
        <legend className={styles.sectionTitle}>How it went</legend>
        <p className={styles.sectionNote}>
          Often known only later. Edit the response to add it then.
        </p>

        <div className={styles.field}>
          <span className={styles.label} id="outcome-label">
            Outcome
          </span>
          <div className={styles.segments} role="radiogroup" aria-labelledby="outcome-label">
            {OUTCOME_OPTIONS.map(([value, label]) => (
              <label key={label} className={styles.segment}>
                <input
                  type="radio"
                  name="outcome"
                  checked={form.outcome === value}
                  onChange={() => update('outcome', value)}
                />
                {label}
              </label>
            ))}
          </div>
        </div>

        <Field
          label="What I’d do differently next time"
          hint={`Up to ${MAX_NEXT_TIME_LENGTH.toLocaleString('en-US')} characters.`}
          error={errors.nextTime}
        >
          {(control) => (
            <textarea
              {...control}
              rows={3}
              value={form.nextTime}
              onChange={(e) => update('nextTime', e.target.value)}
            />
          )}
        </Field>
      </fieldset>

      {errorMessage && <Notice tone="error">{errorMessage}</Notice>}

      <div className={styles.actions}>
        {secondaryAction}
        <Button type="submit" variant="primary" disabled={saving}>
          {saving ? 'Saving…' : submitLabel}
        </Button>
      </div>
    </form>
  );
}
