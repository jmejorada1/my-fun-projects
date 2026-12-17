import { useState } from 'react';
import { messageOf } from '../core/http';
import type { Context, Person } from '../diary/timeline';
import { isNewName, matchPeople } from './person-search';
import styles from './PersonPicker.module.css';

interface PersonPickerProps {
  inputId: string;
  people: Person[];
  contexts: Context[];
  /** People already chosen elsewhere, left out of the matches. */
  exclude: readonly number[];
  onPick: (person: Person) => void;
  /** Creates the person; the picker then picks them. */
  onAdd: (displayName: string, contextId: number) => Promise<Person>;
}

/** Finds a person by name, or adds one inline with a context. */
export function PersonPicker({
  inputId,
  people,
  contexts,
  exclude,
  onPick,
  onAdd,
}: PersonPickerProps) {
  const [query, setQuery] = useState('');
  const [contextId, setContextId] = useState('');
  const [adding, setAdding] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const name = query.trim();
  const matches = matchPeople(people, query, exclude);

  function choose(person: Person) {
    onPick(person);
    setQuery('');
    setErrorMessage(null);
  }

  async function add() {
    if (contextId === '') {
      setErrorMessage('Pick a context for the new person.');
      return;
    }
    setAdding(true);
    setErrorMessage(null);
    try {
      const person = await onAdd(name, Number(contextId));
      setContextId('');
      choose(person);
    } catch (err) {
      setErrorMessage(messageOf(err, 'Could not add the person.'));
    } finally {
      setAdding(false);
    }
  }

  return (
    <div className={styles.picker}>
      <input
        id={inputId}
        type="text"
        placeholder="Type a name"
        autoComplete="off"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />

      {matches.length > 0 && (
        <ul className={styles.matches}>
          {matches.map((person) => (
            <li key={person.id}>
              <button type="button" onClick={() => choose(person)}>
                {person.displayName}{' '}
                <span className={styles.context}>{person.context.displayName}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {isNewName(people, query) && (
        <div className={styles.add}>
          <span>Add “{name}” as</span>
          <select
            aria-label={`Context for ${name}`}
            value={contextId}
            onChange={(e) => setContextId(e.target.value)}
          >
            <option value="">context…</option>
            {contexts.map((context) => (
              <option key={context.id} value={context.id}>
                {context.displayName}
              </option>
            ))}
          </select>
          <button type="button" onClick={add} disabled={adding}>
            {adding ? 'Adding…' : 'Add'}
          </button>
        </div>
      )}

      {errorMessage && (
        <p className={styles.fieldError} role="alert">
          {errorMessage}
        </p>
      )}
    </div>
  );
}
