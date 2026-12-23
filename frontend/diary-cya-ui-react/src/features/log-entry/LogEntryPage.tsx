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
import { Button } from '../../shared/ui/Button';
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
      <main className={styles.page}>
        <div className={styles.intro}>
          <h1>Log an entry</h1>
          <p className={styles.subtitle}>
            Who, what and when are enough for now. The rest can wait.
          </p>
        </div>

        {diary.loadError && (
          <p className={styles.fieldError} role="alert">
            {diary.loadError}
          </p>
        )}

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
                    onChange={() => update('personId', null)}
                  />
                </>
              ) : (
                <PersonPicker
                  label="Who did it"
                  {...pickerProps}
                  onPick={(p) => update('personId', p.id)}
                />
              )}
              {errors.personId && <p className={styles.fieldError}>{errors.personId}</p>}
            </div>

            <div className={styles.field}>
              <label htmlFor="bodyText" className={styles.label}>
                What happened, as facts
              </label>
              <textarea
                id="bodyText"
                rows={5}
                value={form.bodyText}
                aria-invalid={!!errors.bodyText}
                onChange={(e) => update('bodyText', e.target.value)}
              />
              {errors.bodyText && <p className={styles.fieldError}>{errors.bodyText}</p>}
            </div>

            <div className={styles.field}>
              <label htmlFor="occurredAt" className={styles.label}>
                When it happened
              </label>
              <input
                id="occurredAt"
                type="datetime-local"
                className={styles.dateTime}
                value={form.occurredAt}
                aria-invalid={!!errors.occurredAt}
                onChange={(e) => update('occurredAt', e.target.value)}
              />
              {errors.occurredAt && <p className={styles.fieldError}>{errors.occurredAt}</p>}
            </div>
          </fieldset>

          <details className={styles.section}>
            <summary className={styles.sectionTitle}>More details</summary>
            <div className={styles.sectionBody}>
              <div className={styles.field}>
                <label htmlFor="setting" className={styles.label}>
                  Setting
                </label>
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
              </div>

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

              <div className={styles.field}>
                <label htmlFor="source" className={styles.label}>
                  How I know
                </label>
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
              </div>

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

              <div className={styles.field}>
                <label htmlFor="quotes" className={styles.label}>
                  Exact words, one quote per line
                </label>
                <textarea
                  id="quotes"
                  rows={3}
                  value={form.quotes}
                  onChange={(e) => update('quotes', e.target.value)}
                />
              </div>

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

          <details className={styles.section}>
            <summary className={styles.sectionTitle}>Effect on me</summary>
            <div className={styles.sectionBody}>
              <div className={styles.field}>
                <label htmlFor="impact" className={styles.label}>
                  Impact on my work, career or wellbeing
                </label>
                <textarea
                  id="impact"
                  rows={3}
                  value={form.impact}
                  onChange={(e) => update('impact', e.target.value)}
                />
              </div>
              <div className={styles.field}>
                <label htmlFor="feelings" className={styles.label}>
                  How it made me feel
                </label>
                <textarea
                  id="feelings"
                  rows={3}
                  value={form.feelings}
                  onChange={(e) => update('feelings', e.target.value)}
                />
              </div>
            </div>
          </details>

          {errorMessage && (
            <p className={styles.fieldError} role="alert">
              {errorMessage}
            </p>
          )}

          <div className={styles.actions}>
            <Button type="submit" variant="primary" disabled={saving}>
              {saving ? 'Saving…' : 'Save entry'}
            </Button>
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
      <Button variant="quiet" onClick={onChange}>
        Change
      </Button>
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
            className={styles.remove}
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
