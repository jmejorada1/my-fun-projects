import { type FormEvent, type ReactNode, useState } from 'react';
import type { Diary } from '../../core/diary';
import { messageOf } from '../../core/http';
import {
  CATEGORIES,
  type Category,
  DiaryDataError,
  SETTINGS,
  SEVERITIES,
  SOURCES,
  type Setting,
  type Source,
} from '../../diary/diary-schema';
import type { DiaryResponse } from '../../diary/responses';
import type { Person } from '../../diary/timeline';
import { PersonPicker } from '../../shared/PersonPicker';
import { ScreenshotPicker } from '../../shared/ScreenshotPicker';
import { TagPicker } from '../../shared/TagPicker';
import { Button } from '../../shared/ui/Button';
import { Chip } from '../../shared/ui/Chip';
import { Field } from '../../shared/ui/Field';
import { Notice } from '../../shared/ui/Notice';
import text from '../../shared/ui/Text.module.css';
import {
  type EntryForm,
  type PeopleField,
  hasEffect,
  hasMoreDetails,
  peopleOnForm,
  toggleCategory,
  validateEntryForm,
} from './entry-form';
import { LessonsPanel } from './LessonsPanel';
import styles from './EntryEditor.module.css';

const SETTING_OPTIONS = Object.entries(SETTINGS) as [Setting, string][];
const CATEGORY_OPTIONS = Object.entries(CATEGORIES) as [Category, string][];
const SOURCE_OPTIONS = Object.entries(SOURCES) as [Source, string][];
const FEEDBACK_OPTIONS: [boolean | null, string][] = [
  [null, 'Not set'],
  [true, 'Yes'],
  [false, 'No'],
];

/** What the form needs from `useDiary`: people to pick and add, and earlier responses. */
export type EditorDiary = Pick<Diary, 'people' | 'contexts' | 'entries' | 'responses'> & {
  peopleById: ReadonlyMap<number, Person>;
  responsesOf: ReadonlyMap<number, readonly DiaryResponse[]>;
  addPerson: (displayName: string, contextId: number) => Promise<Person>;
};

interface EntryEditorProps {
  diary: EditorDiary;
  initial: EntryForm;
  /**
   * Editing a saved entry: its person can't change (spec §4.3), the
   * sections that have values start open, and there's no "My response" or
   * Lessons panel.
   */
  editing?: boolean;
  /** Screenshots the entry already has, when editing: they count toward the limit. */
  attachedCount?: number;
  submitLabel: string;
  /**
   * Saves the valid form, then attaches the picked screenshots. A rejection
   * shows its message and keeps the form.
   */
  onSave: (form: EntryForm, screenshots: readonly File[]) => Promise<void>;
  /** Shown before the submit button, e.g. a Cancel link. */
  secondaryAction?: ReactNode;
}

/** The log and edit entry form. Quick capture: who, what happened and when are open (A4). */
export function EntryEditor({
  diary,
  initial,
  editing = false,
  attachedCount = 0,
  submitLabel,
  onSave,
  secondaryAction,
}: EntryEditorProps) {
  const [form, setForm] = useState(initial);
  const [screenshots, setScreenshots] = useState<readonly File[]>([]);
  const [showFieldErrors, setShowFieldErrors] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const errors = showFieldErrors ? validateEntryForm(form) : {};
  const onEntry = peopleOnForm(form);
  const person = (id: number | null) => (id === null ? undefined : diary.peopleById.get(id));

  function update<K extends keyof EntryForm>(field: K, value: EntryForm[K]) {
    setForm((f) => ({ ...f, [field]: value }));
  }

  function addPerson(field: PeopleField, picked: Person) {
    setForm((f) => ({ ...f, [field]: [...f[field], picked.id] }));
  }

  function removePerson(field: PeopleField, id: number) {
    setForm((f) => ({ ...f, [field]: f[field].filter((p) => p !== id) }));
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    setShowFieldErrors(true);
    if (saving || Object.keys(validateEntryForm(form)).length > 0) {
      return;
    }
    setSaving(true);
    setErrorMessage(null);
    try {
      await onSave(form, screenshots);
    } catch (err) {
      setErrorMessage(saveErrorMessage(err));
      setSaving(false);
    }
  }

  const pickerProps = {
    people: diary.people,
    contexts: diary.contexts,
    exclude: onEntry,
    onAdd: diary.addPerson,
  };

  return (
    <form className={styles.form} onSubmit={save} noValidate>
      <fieldset className={styles.section}>
        <legend className={styles.sectionTitle}>What happened</legend>

        <div className={styles.field}>
          {form.personId !== null ? (
            <>
              <span className={styles.label}>Who did it</span>
              <ChosenPerson
                person={person(form.personId)}
                showContext
                onChange={editing ? undefined : () => update('personId', null)}
              />
              {editing && (
                <span className={text.muted}>
                  An entry stays with its person. To move it, delete it and log it again.
                </span>
              )}
            </>
          ) : (
            <PersonPicker
              label="Who did it"
              {...pickerProps}
              error={errors.personId}
              onPick={(p) => update('personId', p.id)}
            />
          )}
        </div>

        <Field label="What happened, as facts" error={errors.bodyText}>
          {(control) => (
            <textarea
              {...control}
              rows={5}
              value={form.bodyText}
              onChange={(e) => update('bodyText', e.target.value)}
            />
          )}
        </Field>

        <Field label="When it happened" error={errors.occurredAt}>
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
      </fieldset>

      {!editing && form.personId !== null && (
        <LessonsPanel
          personId={form.personId}
          personName={person(form.personId)?.displayName ?? 'this person'}
          entries={diary.entries}
          responsesOf={diary.responsesOf}
        />
      )}

      <fieldset className={styles.section}>
        <legend className={styles.sectionTitle}>Screenshots</legend>
        <ScreenshotPicker
          value={screenshots}
          onChange={setScreenshots}
          attachedCount={attachedCount}
        />
      </fieldset>

      <details className={styles.section} open={(editing && hasMoreDetails(initial)) || undefined}>
        <summary className={styles.sectionTitle}>More details</summary>
        <div className={styles.sectionBody}>
          <Field label="Setting">
            {(control) => (
              <select
                {...control}
                value={form.setting ?? ''}
                onChange={(e) => update('setting', (e.target.value || null) as Setting | null)}
              >
                <option value="">Not set</option>
                {SETTING_OPTIONS.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            )}
          </Field>

          <div className={styles.field}>
            <span className={styles.label} id="categories-label">
              Categories
            </span>
            <div className={styles.checks} role="group" aria-labelledby="categories-label">
              {CATEGORY_OPTIONS.map(([value, label]) => (
                <label key={value} className={styles.check}>
                  <input
                    type="checkbox"
                    checked={form.categories.includes(value)}
                    onChange={(e) =>
                      update('categories', toggleCategory(form, value, e.target.checked))
                    }
                  />
                  {label}
                </label>
              ))}
            </div>
          </div>

          <div className={styles.field}>
            <span className={styles.label} id="severity-label">
              Severity
            </span>
            <div className={styles.segments} role="radiogroup" aria-labelledby="severity-label">
              {[null, ...SEVERITIES].map((value) => (
                <label key={value ?? 'none'} className={styles.segment}>
                  <input
                    type="radio"
                    name="severity"
                    checked={form.severity === value}
                    onChange={() => update('severity', value)}
                  />
                  {value ?? 'Not set'}
                </label>
              ))}
            </div>
          </div>

          <Field label="How I know">
            {(control) => (
              <select
                {...control}
                value={form.source ?? ''}
                onChange={(e) => update('source', (e.target.value || null) as Source | null)}
              >
                <option value="">Not set</option>
                {SOURCE_OPTIONS.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            )}
          </Field>

          {form.source === 'secondhand' && (
            <div className={styles.field}>
              {form.toldById !== null ? (
                <>
                  <span className={styles.label}>Who told me</span>
                  <ChosenPerson
                    person={person(form.toldById)}
                    onChange={() => update('toldById', null)}
                  />
                </>
              ) : (
                <PersonPicker
                  label="Who told me"
                  {...pickerProps}
                  onPick={(p) => update('toldById', p.id)}
                />
              )}
            </div>
          )}

          <div className={styles.field}>
            <PeopleChips
              people={form.involvedIds.map(person)}
              onRemove={(id) => removePerson('involvedIds', id)}
            />
            <PersonPicker
              label="Others involved"
              {...pickerProps}
              onPick={(p) => addPerson('involvedIds', p)}
            />
          </div>

          <div className={styles.field}>
            <PeopleChips
              people={form.witnessIds.map(person)}
              onRemove={(id) => removePerson('witnessIds', id)}
            />
            <PersonPicker
              label="Witnesses"
              {...pickerProps}
              onPick={(p) => addPerson('witnessIds', p)}
            />
          </div>

          <Field label="Exact words, one quote per line">
            {(control) => (
              <textarea
                {...control}
                rows={3}
                value={form.quotes}
                onChange={(e) => update('quotes', e.target.value)}
              />
            )}
          </Field>

          <div className={styles.field}>
            <span className={styles.label} id="feedback-label">
              Was any actionable or positive feedback given?
            </span>
            <div className={styles.segments} role="radiogroup" aria-labelledby="feedback-label">
              {FEEDBACK_OPTIONS.map(([value, label]) => (
                <label key={label} className={styles.segment}>
                  <input
                    type="radio"
                    name="actionableFeedback"
                    checked={form.actionableFeedback === value}
                    onChange={() => update('actionableFeedback', value)}
                  />
                  {label}
                </label>
              ))}
            </div>
          </div>
        </div>
      </details>

      <details className={styles.section} open={(editing && hasEffect(initial)) || undefined}>
        <summary className={styles.sectionTitle}>Effect on me</summary>
        <div className={styles.sectionBody}>
          <Field label="Impact on my work, career or wellbeing">
            {(control) => (
              <textarea
                {...control}
                rows={3}
                value={form.impact}
                onChange={(e) => update('impact', e.target.value)}
              />
            )}
          </Field>
          <Field label="How it made me feel">
            {(control) => (
              <textarea
                {...control}
                rows={3}
                value={form.feelings}
                onChange={(e) => update('feelings', e.target.value)}
              />
            )}
          </Field>
        </div>
      </details>

      {!editing && (
        <details className={styles.section} open={errors.responseText ? true : undefined}>
          <summary className={styles.sectionTitle}>My response</summary>
          <div className={styles.sectionBody}>
            <p className={styles.sectionNote}>
              What I did or said about it. It’s saved as the entry’s first response; add more, with
              a status and how it went, from the entry’s page.
            </p>
            <Field label="What I did or said" error={errors.responseText}>
              {(control) => (
                <textarea
                  {...control}
                  rows={3}
                  value={form.response.bodyText}
                  onChange={(e) =>
                    update('response', { ...form.response, bodyText: e.target.value })
                  }
                />
              )}
            </Field>
            <TagPicker
              value={form.response.tags}
              responses={diary.responses}
              onChange={(tags) => update('response', { ...form.response, tags })}
            />
          </div>
        </details>
      )}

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

function saveErrorMessage(err: unknown): string {
  return err instanceof DiaryDataError ? err.message : messageOf(err, 'Could not save the entry.');
}

function ChosenPerson({
  person,
  showContext = false,
  onChange,
}: {
  person: Person | undefined;
  showContext?: boolean;
  /** Left out when the person can't be changed. */
  onChange?: () => void;
}) {
  return (
    <p className={styles.chosen}>
      {person && (
        <Chip tone="accent">
          {person.displayName}
          {showContext && ` · ${person.context.displayName}`}
        </Chip>
      )}
      {onChange && (
        <Button variant="quiet" onClick={onChange}>
          Change
        </Button>
      )}
    </p>
  );
}

function PeopleChips({
  people,
  onRemove,
}: {
  people: (Person | undefined)[];
  onRemove: (id: number) => void;
}) {
  const known = people.filter((p): p is Person => p !== undefined);
  if (known.length === 0) {
    return null;
  }
  return (
    <ul className={styles.chips}>
      {known.map((p) => (
        <li key={p.id}>
          <Chip
            tone="accent"
            removeLabel={`Remove ${p.displayName}`}
            onRemove={() => onRemove(p.id)}
          >
            {p.displayName}
          </Chip>
        </li>
      ))}
    </ul>
  );
}
