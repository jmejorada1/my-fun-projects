import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { diaryResponse } from '../test/fixtures';
import type { DiaryResponse } from '../diary/responses';
import { NO_TAGS, type TagSelection } from './tag-picker';
import { TagPicker } from './TagPicker';

const EARLIER: DiaryResponse[] = [
  diaryResponse(
    { id: 1, updatedAt: '2026-11-20T10:00:00Z' },
    { tags: ['stayed-calm'], tagGroups: { 'stayed-calm': 'self-control' } },
  ),
];

function Harness({
  initial = NO_TAGS,
  responses = EARLIER,
  onChange,
}: {
  initial?: TagSelection;
  responses?: DiaryResponse[];
  onChange?: (next: TagSelection) => void;
}) {
  const [value, setValue] = useState(initial);
  return (
    <TagPicker
      value={value}
      responses={responses}
      onChange={(next) => {
        setValue(next);
        onChange?.(next);
      }}
    />
  );
}

function section(name: RegExp) {
  return screen.getByRole('group', { name });
}

describe('TagPicker', () => {
  it('shows each group apart, with its starter tags and the tags added before', () => {
    render(<Harness />);

    expect(within(section(/Positive/)).getByLabelText('honesty')).toBeInTheDocument();
    expect(within(section(/Negative/)).getByLabelText('anger')).toBeInTheDocument();
    expect(within(section(/self-control/)).getByLabelText('stayed-calm')).toBeInTheDocument();
    expect(within(section(/Negative/)).queryByLabelText('honesty')).not.toBeInTheDocument();
  });

  it('picks and unpicks a tag', async () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);

    await userEvent.click(screen.getByLabelText('anger'));
    await userEvent.click(screen.getByLabelText('stayed-calm'));

    expect(onChange).toHaveBeenLastCalledWith({
      tags: ['anger', 'stayed-calm'],
      tagGroups: { 'stayed-calm': 'self-control' },
    });
    expect(screen.getByText('2 of 10 picked')).toBeInTheDocument();

    await userEvent.click(screen.getByLabelText('anger'));

    expect(screen.getByLabelText('anger')).not.toBeChecked();
  });

  it('asks for a new tag’s group, and adds it in a new group', async () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);

    await userEvent.type(screen.getByLabelText('New tag'), 'Walked out');
    await userEvent.click(screen.getByRole('button', { name: 'Add tag' }));

    expect(screen.getByText(/Pick a group for this tag/)).toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();

    await userEvent.selectOptions(screen.getByLabelText('Its group'), 'New group…');
    await userEvent.type(screen.getByLabelText('New group name'), 'Avoiding it{Enter}');

    expect(onChange).toHaveBeenLastCalledWith({
      tags: ['walked-out'],
      tagGroups: { 'walked-out': 'avoiding-it' },
    });
    expect(within(section(/avoiding-it/)).getByLabelText('walked-out')).toBeChecked();
    expect(screen.getByLabelText('New tag')).toHaveValue('');
  });

  it('offers the built-in and added groups for a new tag', async () => {
    render(<Harness />);

    const options = within(screen.getByLabelText('Its group')).getAllByRole('option');

    expect(options.map((o) => o.textContent)).toEqual([
      'Choose a group',
      'Positive',
      'Negative',
      'Neutral',
      'self-control',
      'New group…',
    ]);
  });

  it('suggests the group a reused tag was last saved with', async () => {
    render(<Harness />);

    await userEvent.type(screen.getByLabelText('New tag'), 'Stayed calm');

    expect(screen.getByLabelText('Its group')).toHaveValue('self-control');
  });

  it('does not ask for a starter tag’s group', async () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);

    await userEvent.type(screen.getByLabelText('New tag'), 'Fear');

    expect(screen.queryByLabelText('Its group')).not.toBeInTheDocument();
    expect(screen.getByText('A starter tag: it’s always Negative.')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Add tag' }));

    expect(onChange).toHaveBeenLastCalledWith({ tags: ['fear'], tagGroups: {} });
  });

  it('stops at ten tags', async () => {
    const ten = {
      tags: [
        'courage',
        'forgiveness',
        'hard-work',
        'honesty',
        'love',
        'patience',
        'respect',
        'sacrifice',
        'anger',
        'fear',
      ],
      tagGroups: {},
    };
    render(<Harness initial={ten} />);

    expect(screen.getByLabelText('blame')).toBeDisabled();
    expect(screen.getByLabelText('anger')).toBeEnabled();

    await userEvent.type(screen.getByLabelText('New tag'), 'hate');
    await userEvent.click(screen.getByRole('button', { name: 'Add tag' }));

    expect(screen.getByText(/at most 10 tags/)).toBeInTheDocument();
  });
});
