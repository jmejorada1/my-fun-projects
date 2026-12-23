import { render, screen } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';
import { setCurrentUser } from '../../core/session';
import { fetchCall, jsonResponse, stubFetch } from '../../test/fetch';
import { ALEX, ALICE, SAM, diaryEntry, diaryResponses, postJson } from '../../test/fixtures';
import { EditEntryPage } from './EditEntryPage';

const saved = diaryEntry(
  { id: 5, bodyText: 'Rejected the PR' },
  {
    occurredAt: '2026-11-20T19:30:27.123Z',
    setting: 'code-review',
    categories: ['devalued'],
    severity: 2,
    witnessIds: [SAM.id],
    feelings: 'Embarrassed',
  },
);

function renderEdit(id = 5, ...more: Response[]) {
  const fetchMock = stubFetch(...diaryResponses({ posts: [postJson(saved)] }), ...more);
  render(
    <MemoryRouter initialEntries={[`/entries/${id}/edit`]}>
      <Routes>
        <Route path="/entries/:id/edit" element={<EditEntryPage />} />
        <Route path="/entries/:id" element={<p>Entry detail page</p>} />
      </Routes>
    </MemoryRouter>,
  );
  return { user: userEvent.setup(), fetchMock };
}

const saveChanges = (user: UserEvent) =>
  user.click(screen.getByRole('button', { name: 'Save changes' }));
const sentBody = (fetchMock: ReturnType<typeof stubFetch>) =>
  JSON.parse(String(fetchCall(fetchMock, 3).init.body));

describe('EditEntryPage', () => {
  beforeEach(() => {
    setCurrentUser(ALICE);
  });

  it('opens with the entry filled in and its filled sections open', async () => {
    renderEdit();

    expect(await screen.findByRole('heading', { name: 'Edit entry' })).toBeVisible();
    expect(screen.getByLabelText('What happened, as facts')).toHaveValue('Rejected the PR');
    expect(screen.getByLabelText('Setting')).toHaveValue('code-review');
    expect(screen.getByLabelText('How it made me feel')).toBeVisible();
    expect(screen.getByRole('radio', { name: '2' })).toBeChecked();
    expect(screen.getByText(SAM.displayName)).toBeInTheDocument();
  });

  it('keeps the entry with its person', async () => {
    renderEdit();

    expect(await screen.findByText(`${ALEX.displayName} · Work`)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Change' })).not.toBeInTheDocument();
    expect(screen.getByText(/An entry stays with its person/)).toBeInTheDocument();
  });

  it('sends the whole data with the edit, then opens the entry', async () => {
    const { user, fetchMock } = renderEdit(5, jsonResponse({ id: 5, revision: 2 }));
    await screen.findByRole('heading', { name: 'Edit entry' });

    await user.click(screen.getByRole('radio', { name: '4' }));
    await user.clear(screen.getByLabelText('How it made me feel'));
    await saveChanges(user);

    expect(await screen.findByText('Entry detail page')).toBeInTheDocument();
    const { url, init } = fetchCall(fetchMock, 3);
    expect(url).toMatch(/\/posts\/5$/);
    expect(init.method).toBe('PATCH');
    const { feelings: _cleared, ...kept } = saved.data;
    expect(sentBody(fetchMock)).toEqual({
      userId: ALICE.id,
      bodyText: 'Rejected the PR',
      data: { ...kept, severity: 4 },
    });
  });

  it('sends back exactly what was saved when nothing changed', async () => {
    const { user, fetchMock } = renderEdit(5, jsonResponse({ id: 5, revision: 1 }));
    await screen.findByRole('heading', { name: 'Edit entry' });

    await saveChanges(user);

    await screen.findByText('Entry detail page');
    expect(sentBody(fetchMock)).toEqual({
      userId: ALICE.id,
      bodyText: saved.bodyText,
      data: saved.data,
    });
  });

  it('keeps the form and shows the error when saving fails', async () => {
    const { user } = renderEdit(5, jsonResponse({ detail: 'data: must be at most 32 KB' }, 400));
    await screen.findByRole('heading', { name: 'Edit entry' });

    await saveChanges(user);

    expect(await screen.findByRole('alert')).toHaveTextContent('must be at most 32 KB');
    expect(screen.getByLabelText('What happened, as facts')).toHaveValue('Rejected the PR');
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeEnabled();
  });

  it('cancels back to the entry', async () => {
    renderEdit();

    expect(await screen.findByRole('link', { name: 'Cancel' })).toHaveAttribute(
      'href',
      '/entries/5',
    );
  });

  it('says the entry is not found for an unknown id', async () => {
    renderEdit(99);

    expect(await screen.findByRole('heading', { name: 'Entry not found' })).toBeVisible();
  });
});
