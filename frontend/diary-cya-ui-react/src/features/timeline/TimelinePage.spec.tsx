import { render, screen, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { setCurrentUser } from '../../core/session';
import { fetchCall, jsonResponse, stubFetch } from '../../test/fetch';
import {
  ALEX,
  ALICE,
  MOM,
  SAM,
  diaryEntry,
  diaryResponses,
  pageResponse,
  postJson,
} from '../../test/fixtures';
import { DELETE_TITLE, DELETE_WARNING, TimelinePage } from './TimelinePage';

const alexChat = diaryEntry(
  { id: 1, bodyText: 'Dismissed my design in standup', createdAt: '2026-11-10T12:00:00Z' },
  { occurredAt: '2026-11-10T10:00:00Z', setting: 'chat', categories: ['devalued'] },
);
const alexHostile = diaryEntry(
  { id: 2, bodyText: 'Shouted at me', createdAt: '2026-11-22T20:00:00Z' },
  { occurredAt: '2026-11-20T10:00:00Z', categories: ['hostile'], severity: 4 },
);
const momDinner = diaryEntry(
  { id: 3, personId: MOM.id, bodyText: 'Fine dinner', createdAt: '2026-11-25T20:00:00Z' },
  { occurredAt: '2026-11-25T19:00:00Z', setting: 'family-event', categories: ['positive'] },
);
const ENTRIES = [alexChat, alexHostile, momDinner];

function renderTimeline(posts: unknown[] = ENTRIES.map(postJson), ...more: Response[]) {
  const fetchMock = stubFetch(...diaryResponses({ posts }), ...more);
  render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route path="/" element={<TimelinePage />} />
        <Route path="/entries/new" element={<p>Log entry page</p>} />
      </Routes>
    </MemoryRouter>,
  );
  return { user: userEvent.setup(), fetchMock };
}

const bodies = () =>
  screen
    .queryAllByRole('article')
    .map((card) => within(card).getByText(/./, { selector: 'p' }).textContent);
const cardFor = (text: string) => screen.getByText(text).closest('article') as HTMLElement;

async function confirmDelete(user: UserEvent, text: string) {
  await user.click(within(cardFor(text)).getByRole('button', { name: 'Delete' }));
  await user.click(screen.getByRole('button', { name: 'Delete entry' }));
}

describe('TimelinePage', () => {
  beforeEach(() => {
    setCurrentUser(ALICE);
  });

  it("loads the user's diary and lists entries newest first by when they happened", async () => {
    const { fetchMock } = renderTimeline();

    expect(await screen.findByText('Fine dinner')).toBeInTheDocument();
    expect(bodies()).toEqual(['Fine dinner', 'Shouted at me', 'Dismissed my design in standup']);
    expect(fetchCall(fetchMock, 2).url).toMatch(/\/users\/7\/posts\?page=0/);
  });

  it('shows the person, context, setting, categories and severity', async () => {
    renderTimeline();

    const card = within(
      cardFor(await screen.findByText('Shouted at me').then((e) => e.textContent!)),
    );
    expect(card.getByText('Alex Chen')).toBeInTheDocument();
    expect(card.getByText('· Work')).toBeInTheDocument();
    expect(card.getByText('Hostile, aggressive or demeaning')).toBeInTheDocument();
    expect(card.getByText('Severity 4/5')).toBeInTheDocument();
    expect(within(cardFor('Fine dinner')).getByText('· Family event')).toBeInTheDocument();
  });

  it('shows "logged N days later" only for a gap of a day or more', async () => {
    renderTimeline();

    await screen.findByText('Shouted at me');
    expect(within(cardFor('Shouted at me')).getByText('logged 2 days later')).toBeInTheDocument();
    expect(within(cardFor('Fine dinner')).queryByText(/logged/)).not.toBeInTheDocument();
    expect(within(cardFor('Dismissed my design in standup')).queryByText(/logged/)).toBeNull();
  });

  it('says "1 day" in the singular', async () => {
    const entry = diaryEntry(
      { createdAt: '2026-11-21T15:00:00Z' },
      { occurredAt: '2026-11-20T14:00:00Z' },
    );
    renderTimeline([postJson(entry)]);

    expect(await screen.findByText('logged 1 day later')).toBeInTheDocument();
  });

  it('marks an entry without a setting or categories as needing details', async () => {
    renderTimeline();

    await screen.findByText('Shouted at me');
    expect(within(cardFor('Shouted at me')).getByText('needs details')).toBeInTheDocument();
    expect(within(cardFor('Fine dinner')).queryByText('needs details')).not.toBeInTheDocument();
  });

  it('combines filters, says how many show, and clears them', async () => {
    const { user } = renderTimeline();
    await screen.findByText('Fine dinner');

    await user.selectOptions(screen.getByLabelText('Person'), String(ALEX.id));
    expect(bodies()).toEqual(['Shouted at me', 'Dismissed my design in standup']);

    await user.selectOptions(screen.getByLabelText('Category'), 'devalued');
    expect(bodies()).toEqual(['Dismissed my design in standup']);
    expect(screen.getByText('Showing 1 of 3 entries.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(bodies()).toHaveLength(3);
    expect(screen.queryByRole('button', { name: 'Clear filters' })).not.toBeInTheDocument();
  });

  it('filters by context, date range and text', async () => {
    const { user } = renderTimeline();
    await screen.findByText('Fine dinner');

    await user.selectOptions(screen.getByLabelText('Context'), 'work');
    expect(bodies()).toEqual(['Shouted at me', 'Dismissed my design in standup']);

    await user.type(screen.getByLabelText('From'), '2026-11-15');
    expect(bodies()).toEqual(['Shouted at me']);

    await user.selectOptions(screen.getByLabelText('Context'), '');
    await user.type(screen.getByLabelText('To'), '2026-11-21');
    expect(bodies()).toEqual(['Shouted at me']);

    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    await user.type(screen.getByLabelText('Search entries'), 'DINNER');
    expect(bodies()).toEqual(['Fine dinner']);
    await user.selectOptions(screen.getByLabelText('Person'), String(SAM.id));
    expect(bodies()).toEqual([]);
    await user.selectOptions(screen.getByLabelText('Person'), '');
    expect(bodies()).toEqual(['Fine dinner']);
  });

  it('deletes an entry after the warning', async () => {
    const { user, fetchMock } = renderTimeline(undefined, new Response(null, { status: 204 }));
    await screen.findByText('Fine dinner');

    await user.click(within(cardFor('Fine dinner')).getByRole('button', { name: 'Delete' }));
    const dialog = screen.getByRole('alertdialog', { name: DELETE_TITLE });
    expect(dialog).toHaveTextContent(DELETE_WARNING);
    expect(DELETE_WARNING).toMatch(/weaker evidence/);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    await user.click(within(dialog).getByRole('button', { name: 'Delete entry' }));

    await vi.waitFor(() => expect(screen.queryByText('Fine dinner')).not.toBeInTheDocument());
    const { url, init } = fetchCall(fetchMock, 3);
    expect(url).toMatch(/\/posts\/3$/);
    expect(init.method).toBe('DELETE');
    expect(bodies()).toHaveLength(2);
  });

  it('keeps the entry when the warning is declined', async () => {
    const { user, fetchMock } = renderTimeline();
    await screen.findByText('Fine dinner');

    await user.click(within(cardFor('Fine dinner')).getByRole('button', { name: 'Delete' }));
    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(screen.getByText('Fine dinner')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('shows why a delete failed and keeps the entry', async () => {
    const { user } = renderTimeline(undefined, jsonResponse({ detail: 'Not your post' }, 403));
    await screen.findByText('Fine dinner');

    await confirmDelete(user, 'Fine dinner');

    expect(await screen.findByRole('alert')).toHaveTextContent('Not your post');
    expect(screen.getByText('Fine dinner')).toBeInTheDocument();
    expect(within(cardFor('Fine dinner')).getByRole('button', { name: 'Delete' })).toBeEnabled();
  });

  it('shows "Deleting…" and ignores other deletes while one runs', async () => {
    let respond: (response: Response) => void = () => {};
    const { user, fetchMock } = renderTimeline();
    fetchMock.mockReturnValueOnce(new Promise((resolve) => (respond = resolve)));
    await screen.findByText('Fine dinner');

    await confirmDelete(user, 'Fine dinner');
    expect(
      within(cardFor('Fine dinner')).getByRole('button', { name: 'Deleting…' }),
    ).toBeDisabled();
    await user.click(within(cardFor('Shouted at me')).getByRole('button', { name: 'Delete' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();

    respond(new Response(null, { status: 204 }));
    await vi.waitFor(() => expect(screen.queryByText('Fine dinner')).not.toBeInTheDocument());
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it('shows the extra details under "More"', async () => {
    const full = diaryEntry(
      { id: 5 },
      {
        source: 'secondhand',
        toldById: MOM.id,
        involvedIds: [SAM.id],
        witnessIds: [99],
        quotes: ['You never listen'],
        actionableFeedback: false,
        impact: 'Lost a day',
        feelings: 'Angry',
      },
    );
    renderTimeline([postJson(full)]);

    const more = within((await screen.findByText('More')).closest('details') as HTMLElement);
    expect(more.getByText('Secondhand: someone told me (told by Mom)')).toBeInTheDocument();
    expect(more.getByText('Sam Ortiz')).toBeInTheDocument();
    expect(more.getByText('Unknown person #99')).toBeInTheDocument();
    expect(more.getByText('“You never listen”')).toBeInTheDocument();
    expect(more.getByText('No')).toBeInTheDocument();
    expect(more.getByText('Lost a day')).toBeInTheDocument();
    expect(more.getByText('Angry')).toBeInTheDocument();
  });

  it('links each card to its entry', async () => {
    renderTimeline();

    await screen.findByText('Shouted at me');
    const link = within(cardFor('Shouted at me')).getByRole('link', { name: /^Details/ });
    expect(link).toHaveAttribute('href', '/entries/2');
    expect(link).toHaveAccessibleName(expect.stringContaining(ALEX.displayName));
  });

  it('marks an edited entry, and only that one', async () => {
    const edited = diaryEntry(
      { id: 6, bodyText: 'Edited later', revision: 2, updatedAt: '2026-11-21T09:00:00Z' },
      { setting: 'chat', categories: ['hostile'] },
    );
    renderTimeline([postJson(edited), postJson(alexChat)]);

    await screen.findByText('Edited later');
    expect(within(cardFor('Edited later')).getByText('edited')).toBeInTheDocument();
    expect(
      within(cardFor('Dismissed my design in standup')).queryByText('edited'),
    ).not.toBeInTheDocument();
  });

  it('has no "More" for an entry with nothing extra', async () => {
    renderTimeline([postJson(alexChat)]);

    await screen.findByText('Dismissed my design in standup');
    expect(screen.queryByText('More')).not.toBeInTheDocument();
  });

  it('renders entry text containing markup as text', async () => {
    const markup = '<script>alert(1)</script><img src=x onerror=alert(1)>';
    const entry = diaryEntry({ bodyText: markup }, { quotes: [markup], feelings: markup });
    renderTimeline([postJson(entry)]);

    expect(await screen.findAllByText(markup)).toHaveLength(2);
    expect(screen.getByText(`“${markup}”`)).toBeInTheDocument();
    expect(document.querySelector('script, img')).toBeNull();
  });

  it('folds the filters behind a toggle that counts those set, not the search', async () => {
    const { user } = renderTimeline();
    await screen.findByText('Fine dinner');
    const toggle = screen.getByRole('button', { name: 'Filters' });
    const folded = document.getElementById(toggle.getAttribute('aria-controls')!);

    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(folded).toContainElement(screen.getByLabelText('Person'));
    expect(folded).not.toContainElement(screen.getByLabelText('Search entries'));

    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');

    await user.type(screen.getByLabelText('Search entries'), 'dinner');
    expect(toggle).toHaveAccessibleName('Filters');
    await user.selectOptions(screen.getByLabelText('Person'), String(MOM.id));
    await user.selectOptions(screen.getByLabelText('Category'), 'positive');
    expect(toggle).toHaveAccessibleName('Filters (2)');

    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
  });

  it('says when no entries match the filters', async () => {
    const { user } = renderTimeline();
    await screen.findByText('Fine dinner');

    await user.selectOptions(screen.getByLabelText('Person'), String(SAM.id));
    expect(screen.getByText('No entries match these filters.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(screen.queryByText('No entries match these filters.')).not.toBeInTheDocument();
  });

  it('shows an empty state with a link to log the first entry', async () => {
    const { user } = renderTimeline([]);

    expect(await screen.findByRole('heading', { name: 'No entries yet' })).toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: 'Log the first one.' }));

    expect(screen.getByText('Log entry page')).toBeInTheDocument();
  });

  it('skips replies and other kinds, and counts entries it cannot read', async () => {
    renderTimeline([
      postJson(alexChat),
      { ...postJson(alexHostile), parentPostId: 1 },
      { ...postJson(momDinner), data: { schemaVersion: 1, kind: 'response' } },
      { ...postJson(diaryEntry({ id: 8 })), data: { schemaVersion: 2, kind: 'entry' } },
    ]);

    await screen.findByText('Dismissed my design in standup');
    expect(bodies()).toEqual(['Dismissed my design in standup']);
    expect(screen.getByRole('status')).toHaveTextContent(
      '1 entry couldn’t be read by this version of the app.',
    );
  });

  it('shows why the diary could not load', async () => {
    stubFetch(jsonResponse({ detail: 'Unknown domain' }, 400), jsonResponse([]), pageResponse([]));
    render(
      <MemoryRouter>
        <TimelinePage />
      </MemoryRouter>,
    );

    expect(await screen.findByRole('alert')).toHaveTextContent('Unknown domain');
    expect(screen.queryByText('Loading…')).not.toBeInTheDocument();
  });
});
