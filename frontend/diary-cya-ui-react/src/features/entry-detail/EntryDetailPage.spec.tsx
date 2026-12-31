import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setCurrentUser } from '../../core/session';
import { formatDateTime } from '../../diary/entry-fields';
import { fetchCall, jsonResponse, stubFetch } from '../../test/fetch';
import {
  ALEX,
  ALICE,
  MOM,
  SAM,
  attachment,
  diaryEntry,
  diaryResponse,
  diaryResponses,
  entryData,
  postJson,
  replyJson,
  responseData,
} from '../../test/fixtures';
import { EntryDetailPage } from './EntryDetailPage';

const edited = diaryEntry(
  {
    id: 5,
    bodyText: 'Rejected the PR in front of the team',
    createdAt: '2026-11-22T20:00:00Z',
    updatedAt: '2026-11-24T09:00:00Z',
    revision: 3,
  },
  {
    occurredAt: '2026-11-20T15:00:00Z',
    setting: 'code-review',
    severity: 4,
    witnessIds: [SAM.id],
    feelings: 'Embarrassed',
  },
);

const revisionsJson = [
  {
    id: 51,
    postId: 5,
    revisionNumber: 2,
    bodyText: 'Rejected the PR in front of the team',
    data: entryData({ occurredAt: '2026-11-20T15:00:00Z', setting: 'code-review', severity: 2 }),
    createdAt: '2026-11-23T08:00:00Z',
    supersededAt: '2026-11-24T09:00:00Z',
  },
  {
    id: 50,
    postId: 5,
    revisionNumber: 1,
    bodyText: 'Rejected the PR',
    data: entryData({ occurredAt: '2026-11-20T15:00:00Z', setting: 'code-review', severity: 2 }),
    createdAt: '2026-11-22T20:00:00Z',
    supersededAt: '2026-11-23T08:00:00Z',
  },
];

function renderDetail(id: number, posts: unknown[], ...more: Response[]) {
  const fetchMock = stubFetch(...diaryResponses({ posts }), ...more);
  render(
    <MemoryRouter initialEntries={[`/entries/${id}`]}>
      <Routes>
        <Route path="/entries/:id" element={<EntryDetailPage />} />
      </Routes>
    </MemoryRouter>,
  );
  return fetchMock;
}

const versions = () =>
  within(screen.getByRole('list', { name: 'Earlier versions, newest first' })).getAllByRole(
    'listitem',
  );

describe('EntryDetailPage', () => {
  beforeEach(() => {
    setCurrentUser(ALICE);
  });

  it('shows every field, with recorded-at next to when it happened', async () => {
    renderDetail(5, [postJson(edited)], jsonResponse(revisionsJson));

    expect(await screen.findByRole('heading', { level: 1, name: ALEX.displayName })).toBeVisible();
    expect(
      screen.getByText('Rejected the PR in front of the team', { selector: 'p' }),
    ).toBeInTheDocument();
    const times = screen.getByText('Happened').closest('dl') as HTMLElement;
    expect(within(times).getByText(formatDateTime('2026-11-20T15:00:00Z'))).toBeInTheDocument();
    expect(within(times).getByText(formatDateTime('2026-11-22T20:00:00Z'))).toBeInTheDocument();
    expect(within(times).getByText(/logged 2 days later/)).toBeInTheDocument();
    expect(within(times).getByText(formatDateTime('2026-11-24T09:00:00Z'))).toBeInTheDocument();
    const article = screen.getAllByRole('article')[0]!;
    expect(within(article).getByText('Code review')).toBeInTheDocument();
    expect(within(article).getByText('4/5')).toBeInTheDocument();
    expect(within(article).getByText(SAM.displayName)).toBeInTheDocument();
    expect(within(article).getByText('Embarrassed')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Edit entry' })).toHaveAttribute(
      'href',
      '/entries/5/edit',
    );
  });

  it('lists earlier versions newest first, with what each edit changed', async () => {
    const fetchMock = renderDetail(5, [postJson(edited)], jsonResponse(revisionsJson));

    await screen.findByRole('heading', { name: 'Version 2' });
    const [second, first] = versions();
    expect(within(second!).getByRole('heading')).toHaveTextContent('Version 2');
    expect(within(second!).getByText('Severity')).toBeInTheDocument();
    expect(within(second!).getByText('2/5')).toBeInTheDocument();
    expect(within(second!).getByText('4/5')).toBeInTheDocument();
    expect(within(second!).getByText('Witnesses')).toBeInTheDocument();
    expect(within(second!).getByText('How it made me feel')).toBeInTheDocument();
    expect(within(second!).getAllByText('Not set')).toHaveLength(2);
    expect(within(first!).getByText('What happened')).toBeInTheDocument();
    expect(within(first!).getByText('Rejected the PR')).toBeInTheDocument();
    expect(within(first!).queryByText('Severity')).not.toBeInTheDocument();
    expect(fetchCall(fetchMock, 4).url).toMatch(/\/posts\/5\/revisions$/);
  });

  it('says there are no edits yet, without asking for revisions', async () => {
    const fetchMock = renderDetail(1, [postJson(diaryEntry({ id: 1 }))]);

    expect(await screen.findByText(/No edits yet/)).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(screen.queryByText('Last edited')).not.toBeInTheDocument();
  });

  it('shows the text of a version it cannot compare', async () => {
    const unreadable = { ...revisionsJson[0], data: { kind: 'entry', schemaVersion: 2 } };
    renderDetail(5, [postJson(edited)], jsonResponse([unreadable, revisionsJson[1]]));

    await screen.findByRole('heading', { name: 'Version 2' });
    const [second, first] = versions();
    expect(within(second!).getByText(/can’t compare this version/)).toBeInTheDocument();
    expect(within(first!).getByText(/can’t compare this version/)).toBeInTheDocument();
  });

  it('says so when an edit changed nothing it shows', async () => {
    const entry = diaryEntry({ id: 6, revision: 2 }, { severity: 1 });
    const same = { ...revisionsJson[1], revisionNumber: 1, bodyText: entry.bodyText };
    renderDetail(6, [postJson(entry)], jsonResponse([{ ...same, data: entry.data }]));

    expect(await screen.findByText('The edit changed nothing this app shows.')).toBeVisible();
  });

  it('shows an error when the history fails to load', async () => {
    renderDetail(5, [postJson(edited)], jsonResponse({ detail: 'Boom' }, 500));

    expect(await screen.findByRole('alert')).toHaveTextContent('Boom');
  });

  it('says the entry is not found for an unknown id', async () => {
    renderDetail(99, [postJson(edited)]);

    expect(await screen.findByRole('heading', { name: 'Entry not found' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Back to the timeline' })).toHaveAttribute('href', '/');
  });

  it('shows the load error instead of "not found" when the diary fails to load', async () => {
    stubFetch(jsonResponse({ detail: 'Database down' }, 500), ...diaryResponses().slice(1));
    render(
      <MemoryRouter initialEntries={['/entries/5']}>
        <Routes>
          <Route path="/entries/:id" element={<EntryDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByRole('alert')).toHaveTextContent('Database down');
    expect(screen.queryByText('Entry not found')).not.toBeInTheDocument();
  });

  it('renders markup in the entry and its history as text', async () => {
    const markup = '<img src=x onerror=alert(1)>';
    const entry = diaryEntry({ id: 7, bodyText: markup, revision: 2 }, { feelings: markup });
    const old = { ...revisionsJson[1], bodyText: `${markup} old`, data: entry.data };
    renderDetail(7, [postJson(entry)], jsonResponse([{ ...old, revisionNumber: 1 }]));

    await screen.findByRole('heading', { name: 'Version 1' });
    expect(screen.getAllByText(markup).length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(`${markup} old`)).toBeInTheDocument();
    expect(document.querySelector('img')).toBeNull();
  });

  it('names a person it does not know by ID', async () => {
    const entry = diaryEntry({ id: 8, personId: 404 }, { involvedIds: [MOM.id] });
    renderDetail(8, [postJson(entry)]);

    expect(await screen.findByRole('heading', { name: 'Unknown person #404' })).toBeVisible();
    expect(screen.getByText(MOM.displayName)).toBeInTheDocument();
  });
});

describe('EntryDetailPage responses', () => {
  beforeEach(() => {
    setCurrentUser(ALICE);
  });

  const entry = diaryEntry({ id: 5, bodyText: 'Rejected the PR' });
  const later = diaryResponse(
    { id: 61, entryId: 5, bodyText: 'Raised it with my manager', revision: 2 },
    {
      occurredAt: '2026-11-23T10:00:00Z',
      tags: ['honesty', 'stayed-calm'],
      tagGroups: { 'stayed-calm': 'self-control' },
      status: 'reported',
      reportedTo: 'My manager',
      outcome: 'helped',
      nextTime: 'Raise it in the meeting',
    },
  );
  const first = diaryResponse(
    { id: 60, entryId: 5, bodyText: 'Snapped back' },
    { occurredAt: '2026-11-20T15:05:00Z', tags: ['anger'] },
  );
  const laterRevisions = [
    {
      revisionNumber: 1,
      bodyText: 'Raised it with my manager',
      data: responseData({ occurredAt: '2026-11-23T10:00:00Z', tags: ['honesty'] }),
      createdAt: '2026-11-23T10:05:00Z',
      supersededAt: '2026-11-25T09:00:00Z',
    },
  ];

  function renderResponses(...more: Response[]) {
    const posts = [postJson(entry), replyJson(later), replyJson(first)];
    return renderDetail(5, posts, ...more);
  }

  const responseCards = () =>
    within(screen.getByRole('list', { name: 'My responses, oldest first' })).getAllByRole(
      'article',
    );

  it('lists my responses oldest first, with tags, status, outcome and next time', async () => {
    renderResponses(jsonResponse(laterRevisions));

    await screen.findByRole('heading', { name: 'My responses' });
    const [one, two] = responseCards();
    expect(one).toHaveTextContent('Snapped back');
    expect(within(one!).getByRole('list', { name: 'Tags' })).toHaveTextContent(
      '−anger, Negative group',
    );
    expect(two).toHaveTextContent('Raised it with my manager');
    expect(within(two!).getByRole('list', { name: 'Tags' })).toHaveTextContent(
      '+honesty, Positive groupstayed-calm, self-control group',
    );
    const fields = within(two!.querySelector('dl')!);
    expect(fields.getByText('Reported')).toBeInTheDocument();
    expect(fields.getByText('My manager')).toBeInTheDocument();
    expect(fields.getByText('Helped')).toBeInTheDocument();
    expect(fields.getByText('Raise it in the meeting')).toBeInTheDocument();
    expect(within(two!).getByText('edited')).toBeInTheDocument();
    expect(within(one!).queryByText('edited')).not.toBeInTheDocument();
  });

  it('links to adding a response and to editing each one', async () => {
    renderResponses(jsonResponse(laterRevisions));

    expect(await screen.findByRole('link', { name: 'Add response' })).toHaveAttribute(
      'href',
      '/entries/5/responses/new',
    );
    const edit = screen.getByRole('link', {
      name: `Edit response: ${formatDateTime(first.data.occurredAt)}`,
    });
    expect(edit).toHaveAttribute('href', '/entries/5/responses/60/edit');
  });

  it('shows an edited response’s own history, and loads none for the others', async () => {
    const fetchMock = renderResponses(jsonResponse(laterRevisions));

    expect(await screen.findByText('History: 1 earlier version')).toBeInTheDocument();
    const versions = await screen.findByRole('list', {
      name: 'Earlier versions of this response, newest first',
    });
    expect(within(versions).getByRole('heading', { name: 'Version 1' })).toBeInTheDocument();
    expect(within(versions).getByText('Tags')).toBeInTheDocument();
    expect(within(versions).getByText('Outcome')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(5);
    expect(fetchCall(fetchMock, 4).url).toMatch(/\/posts\/61\/revisions$/);
  });

  it('shows why a response’s history could not load', async () => {
    renderResponses(jsonResponse({ detail: 'Down for maintenance' }, 503));

    expect(await screen.findByRole('alert')).toHaveTextContent('Down for maintenance');
  });

  it('says when there are no responses yet', async () => {
    renderDetail(5, [postJson(entry)]);

    expect(await screen.findByText(/None yet/)).toBeInTheDocument();
  });

  it('shows markup in a response as text', async () => {
    const markup = diaryResponse(
      { id: 70, entryId: 5, bodyText: '<img src=x onerror=alert(1)>' },
      { tags: ['<b>x</b>'], tagGroups: { '<b>x</b>': '<i>g</i>' }, nextTime: '<script>1</script>' },
    );
    renderDetail(5, [postJson(entry), replyJson(markup)]);

    expect(await screen.findByText('<img src=x onerror=alert(1)>')).toBeInTheDocument();
    expect(screen.getByText('<script>1</script>')).toBeInTheDocument();
    expect(document.querySelector('img, b, i, script')).toBeNull();
  });
});

describe('EntryDetailPage screenshots', () => {
  const entry = diaryEntry({ id: 5, bodyText: 'Rejected the PR' });
  const reply = diaryResponse({ id: 61, entryId: 5 }, { occurredAt: '2026-11-21T14:00:00Z' });
  const onEntry = attachment({ id: 1, postId: 5, originalFilename: 'standup.png' });
  const onReply = attachment({ id: 2, postId: 61, originalFilename: 'email.png' });
  const png = () => new Response(new Uint8Array([0x89, 0x50, 0x4e, 0x47]));

  beforeEach(() => {
    setCurrentUser(ALICE);
    vi.spyOn(URL, 'createObjectURL').mockImplementation(() => 'blob:test');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  });

  afterEach(() => vi.restoreAllMocks());

  function renderWithScreenshots(...more: Response[]) {
    const fetchMock = stubFetch(
      ...diaryResponses({
        posts: [postJson(entry), replyJson(reply)],
        attachments: [onEntry, onReply],
      }),
      png(),
      png(),
      ...more,
    );
    render(
      <MemoryRouter initialEntries={['/entries/5']}>
        <Routes>
          <Route path="/entries/:id" element={<EntryDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );
    return { user: userEvent.setup(), fetchMock };
  }

  it("shows the entry's screenshots and each response's, with their hashes", async () => {
    renderWithScreenshots();

    const entryShots = await screen.findByRole('list', { name: 'Screenshots of the entry' });
    expect(
      await within(entryShots).findByRole('img', { name: 'Screenshot: standup.png' }),
    ).toBeInTheDocument();
    expect(entryShots).toHaveTextContent(onEntry.sha256);
    const replyShots = screen.getByRole('list', {
      name: `Screenshots of the response: ${formatDateTime(reply.data.occurredAt)}`,
    });
    expect(
      await within(replyShots).findByRole('img', { name: 'Screenshot: email.png' }),
    ).toBeInTheDocument();
  });

  it('removes a screenshot after the warning', async () => {
    const { user, fetchMock } = renderWithScreenshots(new Response(null, { status: 204 }));
    await screen.findByRole('img', { name: 'Screenshot: standup.png' });

    await user.click(screen.getByRole('button', { name: 'Remove screenshot: standup.png' }));
    await user.click(screen.getByRole('button', { name: 'Remove screenshot' }));

    await waitFor(() =>
      expect(
        screen.queryByRole('list', { name: 'Screenshots of the entry' }),
      ).not.toBeInTheDocument(),
    );
    const call = fetchCall(fetchMock, 6);
    expect(call.url).toMatch(/\/attachments\/1$/);
    expect(call.init.method).toBe('DELETE');
  });
});
