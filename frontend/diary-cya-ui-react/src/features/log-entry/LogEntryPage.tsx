import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { createTopLevelPost } from '../../api/posts';
import { messageOf } from '../../core/http';
import { useCurrentUser } from '../../core/session';
import { useDiary } from '../../core/useDiary';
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
import type { Person } from '../../diary/timeline';
import { AppHeader } from '../../shared/AppHeader';
import { PersonPicker } from '../../shared/PersonPicker';
import {
  type EntryForm,
  type PeopleField,
  newEntryForm,
  peopleOnForm,
  toEntryData,
  toggleCategory,
  validateEntryForm,
} from './entry-form';
import styles from './LogEntryPage.module.css';

const SETTING_OPTIONS = Object.entries(SETTINGS) as [Setting, string][];
const CATEGORY_OPTIONS = Object.entries(CATEGORIES) as [Category, string][];
const SOURCE_OPTIONS = Object.entries(SOURCES) as [Source, string][];
const FEEDBACK_OPTIONS: [boolean | null, string][] = [
  [null, 'Not set'],
  [true, 'Yes'],
  [false, 'No'],
];

/** Quick capture: who, what happened and when are open; the rest can wait (A4). */
export function LogEntryPage() {
  const navigate = useNavigate();
  const user = useCurrentUser();
  const diary = useDiary();
  const [form, setForm] = useState(() => newEntryForm(new Date()));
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
    if (saving || !user || Object.keys(validateEntryForm(form)).length > 0) {
      return;
    }
    setSaving(true);
    setErrorMessage(null);
    try {
      await createTopLevelPost(form.personId!, user.id, form.bodyText.trim(), toEntryData(form));
      navigate('/');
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
    <>
      <AppHeader />
      <main className={styles.logEntry}>
        <h1>Log an entry</h1>

        {diary.loadError && (
          <p className={styles.fieldError} role="alert">
            {diary.loadError}
          </p>
        )}

        <form className={styles.form} onSubmit={save} noValidate>
          <fieldset>
            <legend>What happened</legend>

            <label htmlFor="person">Who did it</label>
            {form.personId !== null ? (
              <ChosenPerson
                person={person(form.personId)}
                showContext
                onChange={() => update('personId', null)}
              />
            ) : (
              <PersonPicker
                inputId="person"
                {...pickerProps}
                onPick={(p) => update('personId', p.id)}
              />
            )}
            {errors.personId && <p className={styles.fieldError}>{errors.personId}</p>}

            <label htmlFor="bodyText">What happened, as facts</label>
            <textarea
              id="bodyText"
              rows={5}
              value={form.bodyText}
              aria-invalid={!!errors.bodyText}
              onChange={(e) => update('bodyText', e.target.value)}
            />
            {errors.bodyText && <p className={styles.fieldError}>{errors.bodyText}</p>}

            <label htmlFor="occurredAt">When it happened</label>
            <input
              id="occurredAt"
              type="datetime-local"
              value={form.occurredAt}
              aria-invalid={!!errors.occurredAt}
              onChange={(e) => update('occurredAt', e.target.value)}
            />
            {errors.occurredAt && <p className={styles.fieldError}>{errors.occurredAt}</p>}

            <details>
              <summary>More details</summary>

              <label htmlFor="setting">Setting</label>
              <select
                id="setting"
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

              <span className={styles.groupLabel} id="categories-label">
                Categories
              </span>
              <div className={styles.options} role="group" aria-labelledby="categories-label">
                {CATEGORY_OPTIONS.map(([value, label]) => (
                  <label key={value} className={styles.option}>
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

              <span className={styles.groupLabel} id="severity-label">
                Severity
              </span>
              <div className={styles.inline} role="radiogroup" aria-labelledby="severity-label">
                {[null, ...SEVERITIES].map((value) => (
                  <label key={value ?? 'none'} className={styles.option}>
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

              <label htmlFor="source">How I know</label>
              <select
                id="source"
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

              {form.source === 'secondhand' && (
                <>
                  <label htmlFor="toldBy">Who told me</label>
                  {form.toldById !== null ? (
                    <ChosenPerson
                      person={person(form.toldById)}
                      onChange={() => update('toldById', null)}
                    />
                  ) : (
                    <PersonPicker
                      inputId="toldBy"
                      {...pickerProps}
                      onPick={(p) => update('toldById', p.id)}
                    />
                  )}
                </>
              )}

              <label htmlFor="involved">Others involved</label>
              <PeopleChips
                people={form.involvedIds.map(person)}
                onRemove={(id) => removePerson('involvedIds', id)}
              />
              <PersonPicker
                inputId="involved"
                {...pickerProps}
                onPick={(p) => addPerson('involvedIds', p)}
              />

              <label htmlFor="witnesses">Witnesses</label>
              <PeopleChips
                people={form.witnessIds.map(person)}
                onRemove={(id) => removePerson('witnessIds', id)}
              />
              <PersonPicker
                inputId="witnesses"
                {...pickerProps}
                onPick={(p) => addPerson('witnessIds', p)}
              />

              <label htmlFor="quotes">Exact words, one quote per line</label>
              <textarea
                id="quotes"
                rows={3}
                value={form.quotes}
                onChange={(e) => update('quotes', e.target.value)}
              />

              <span className={styles.groupLabel} id="feedback-label">
                Was any actionable or positive feedback given?
              </span>
              <div className={styles.inline} role="radiogroup" aria-labelledby="feedback-label">
                {FEEDBACK_OPTIONS.map(([value, label]) => (
                  <label key={label} className={styles.option}>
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
            </details>
          </fieldset>

          <details>
            <summary>Effect on me</summary>
            <label htmlFor="impact">Impact on my work, career or wellbeing</label>
            <textarea
              id="impact"
              rows={3}
              value={form.impact}
              onChange={(e) => update('impact', e.target.value)}
            />
            <label htmlFor="feelings">How it made me feel</label>
            <textarea
              id="feelings"
              rows={3}
              value={form.feelings}
              onChange={(e) => update('feelings', e.target.value)}
            />
          </details>

          {errorMessage && (
            <p className={styles.fieldError} role="alert">
              {errorMessage}
            </p>
          )}

          <div className={styles.actions}>
            <button type="submit" disabled={saving}>
              {saving ? 'Saving…' : 'Save entry'}
            </button>
          </div>
        </form>
      </main>
    </>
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
  onChange: () => void;
}) {
  return (
    <p className={styles.chosen}>
      {person && (
        <span className={styles.chip}>
          {person.displayName}
          {showContext && ` · ${person.context.displayName}`}
        </span>
      )}
      <button type="button" className={styles.link} onClick={onChange}>
        Change
      </button>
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
        <li key={p.id} className={styles.chip}>
          {p.displayName}
          <button
            type="button"
            className={styles.link}
            aria-label={`Remove ${p.displayName}`}
            onClick={() => onRemove(p.id)}
          >
            ×
          </button>
        </li>
      ))}
    </ul>
  );
}
