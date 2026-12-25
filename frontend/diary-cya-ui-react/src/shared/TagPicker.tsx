import { type KeyboardEvent, useId, useMemo, useState } from 'react';
import {
  BUILT_IN_GROUPS,
  MAX_TAGS,
  isStarterTag,
  normalizeTag,
  tagGroupOf,
} from '../diary/diary-schema';
import type { DiaryResponse } from '../diary/responses';
import { addedGroups, groupLabel, groupPalette, groupSign, lastGroups } from '../diary/tags';
import {
  type TagSelection,
  addTypedTag,
  pickerSections,
  suggestedGroup,
  toggleTag,
} from './tag-picker';
import { Button } from './ui/Button';
import { Chip } from './ui/Chip';
import { Field } from './ui/Field';
import text from './ui/Text.module.css';
import styles from './TagPicker.module.css';

/** The group select's value for "name a new group". Normalized names never start with `_`. */
const NEW_GROUP = '_new';

interface TagPickerProps {
  value: TagSelection;
  onChange: (next: TagSelection) => void;
  /** Every loaded response: the tags used before, and the groups added. */
  responses: readonly DiaryResponse[];
}

/**
 * Response tags, each group shown apart. Adding a tag asks for its group,
 * and a tag used before suggests the group it was last saved with (Q19).
 */
export function TagPicker({ value, onChange, responses }: TagPickerProps) {
  const labelId = useId();
  const last = useMemo(() => lastGroups(responses), [responses]);
  const [typed, setTyped] = useState('');
  const [group, setGroup] = useState('');
  const [newGroup, setNewGroup] = useState('');
  const [error, setError] = useState<string | null>(null);

  const full = value.tags.length >= MAX_TAGS;
  const typedTag = normalizeTag(typed);
  const starterGroup = isStarterTag(typedTag) ? tagGroupOf(typedTag, {}) : null;
  const groups = [
    ...new Set([...addedGroups(responses), ...Object.values(value.tagGroups)]),
  ].filter((g) => !Object.hasOwn(BUILT_IN_GROUPS, g));

  function type(next: string) {
    setTyped(next);
    setError(null);
    const suggestion = suggestedGroup(next, last);
    if (suggestion !== null && !isStarterTag(normalizeTag(next))) {
      setGroup(suggestion);
    }
  }

  function add() {
    const result = addTypedTag(value, typed, group === NEW_GROUP ? newGroup : group);
    if ('error' in result) {
      setError(result.error);
      return;
    }
    onChange(result.selection);
    setTyped('');
    setGroup('');
    setNewGroup('');
  }

  function addOnEnter(event: KeyboardEvent) {
    if (event.key === 'Enter') {
      event.preventDefault();
      add();
    }
  }

  return (
    <div className={styles.picker} role="group" aria-labelledby={labelId}>
      <div className={styles.heading}>
        <span id={labelId} className={styles.label}>
          Tags
        </span>
        <span className={text.muted}>
          {value.tags.length} of {MAX_TAGS} picked
        </span>
      </div>

      {pickerSections(value, last).map((section) => (
        <fieldset key={section.group} className={styles.section}>
          <legend className={styles.legend}>
            <Chip palette={groupPalette(section.group)}>
              {groupSign(section.group) && (
                <span aria-hidden="true">{groupSign(section.group)}</span>
              )}
              {groupLabel(section.group)}
            </Chip>
          </legend>
          <div className={styles.tags}>
            {section.tags.map((tag) => {
              const picked = value.tags.includes(tag);
              return (
                <label key={tag} className={styles.tag}>
                  <input
                    type="checkbox"
                    checked={picked}
                    disabled={!picked && full}
                    onChange={(e) =>
                      onChange(toggleTag(value, tag, section.group, e.target.checked))
                    }
                  />
                  {tag}
                </label>
              );
            })}
          </div>
        </fieldset>
      ))}

      <div className={styles.add}>
        <Field label="New tag" error={error}>
          {(control) => (
            <input
              {...control}
              type="text"
              value={typed}
              maxLength={64}
              onChange={(e) => type(e.target.value)}
              onKeyDown={addOnEnter}
            />
          )}
        </Field>
        {starterGroup ? (
          <p className={`${styles.starter} ${text.muted}`}>
            A starter tag: it’s always {groupLabel(starterGroup)}.
          </p>
        ) : (
          <Field label="Its group">
            {(control) => (
              <select {...control} value={group} onChange={(e) => setGroup(e.target.value)}>
                <option value="">Choose a group</option>
                {Object.entries(BUILT_IN_GROUPS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
                {groups.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
                <option value={NEW_GROUP}>New group…</option>
              </select>
            )}
          </Field>
        )}
        {group === NEW_GROUP && !starterGroup && (
          <Field label="New group name">
            {(control) => (
              <input
                {...control}
                type="text"
                value={newGroup}
                maxLength={64}
                onChange={(e) => setNewGroup(e.target.value)}
                onKeyDown={addOnEnter}
              />
            )}
          </Field>
        )}
        <Button className={styles.addButton} onClick={add}>
          Add tag
        </Button>
      </div>
    </div>
  );
}
