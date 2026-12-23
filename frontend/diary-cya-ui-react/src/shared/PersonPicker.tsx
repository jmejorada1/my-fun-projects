import { useState } from 'react';
import {
  Autocomplete,
  FieldError,
  Input,
  Label,
  ListBox,
  ListBoxItem,
  Text,
  TextField,
} from 'react-aria-components';
import { messageOf } from '../core/http';
import type { Context, Person } from '../diary/timeline';
import { isNewName, matchPeople } from './person-search';
import { Button } from './ui/Button';
import { Notice } from './ui/Notice';
import styles from './PersonPicker.module.css';

interface PersonPickerProps {
  label: string;
  /** Why the field is invalid; shown under the input and linked to it. */
  error?: string;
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
  label,
  error,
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
      <Autocomplete inputValue={query} onInputChange={setQuery}>
        <TextField className={styles.field} isInvalid={Boolean(error)}>
          <Label className={styles.label}>{label}</Label>
          <Input className={styles.input} placeholder="Type a name" />
          <FieldError className={styles.error}>{error}</FieldError>
        </TextField>
        {matches.length > 0 && (
          <ListBox
            className={styles.matches}
            aria-label={`People matching “${name}”`}
            items={matches}
            onAction={(key) => {
              const person = matches.find((p) => p.id === key);
              if (person) {
                choose(person);
              }
            }}
          >
            {(person: Person) => (
              <ListBoxItem id={person.id} textValue={person.displayName} className={styles.option}>
                <Text slot="label">{person.displayName}</Text>
                <Text slot="description" className={styles.context}>
                  {person.context.displayName}
                </Text>
              </ListBoxItem>
            )}
          </ListBox>
        )}
      </Autocomplete>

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
          <Button onClick={add} disabled={adding}>
            {adding ? 'Adding…' : 'Add'}
          </Button>
        </div>
      )}

      {errorMessage && <Notice tone="error">{errorMessage}</Notice>}
    </div>
  );
}
