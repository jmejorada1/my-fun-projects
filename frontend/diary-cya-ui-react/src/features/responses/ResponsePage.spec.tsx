import { render, screen } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';
import { setCurrentUser } from '../../core/session';
import { fetchCall, jsonResponse, stubFetch } from '../../test/fetch';
import {
  ALICE,
  attachment,
  diaryEntry,
  diaryResponse,
  diaryResponses,
  pngFile,
  postJson,
  replyJson,
} from '../../test/fixtures';
import { ResponsePage } from './ResponsePage';

const entry = diaryEntry({ id: 5, bodyText: 'Rejected the PR' });
const anger = diaryResponse(
  { id: 50, entryId: 5, bodyText: 'Snapped back' },
  { occurredAt: '2026-11-21T14:00:27Z', tags: ['anger'] },
);
const calm = diaryResponse(
  { id: 51, entryId: 5, bodyText: 'Waited it out' },
  { tags: ['stayed-calm'], tagGroups: { 'stayed-calm': 'self-control' } },
);

function renderPage(path: string, ...more: Response[]) {
  const other = diaryEntry({ id: 6, bodyText: 'Another day' });
  const posts = [postJson(entry), postJson(other), replyJson(anger), replyJson(calm)];
  const fetchMock = stubFetch(...diaryResponses({ posts }), ...more);
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/entries/:id/responses/new" element={<ResponsePage />} />
        <Route path="/entries/:id/responses/:responseId/edit" element={<ResponsePage />} />
        <Route path="/entries/:id" element={<p>Entry detail page</p>} />
      </Routes>
    </MemoryRouter>,
  );
  return { user: userEvent.setup(), fetchMock };
}

const sentBody = (fetchMock: ReturnType<typeof stubFetch>) =>
  JSON.parse(String(fetchCall(fetchMock, 4).init.body));
const submit = (user: UserEvent, name: string) => user.click(screen.getByRole('button', { name }));

describe('ResponsePage', () => {
  beforeEach(() => {
    setCurrentUser(ALICE);
  });

  it('adds a response with every field, as a reply to the entry', async () => {
    const before = Date.now();
    const { user, fetchMock } = renderPage('/entries/5/responses/new', jsonResponse({}, 201));
    await screen.findByRole('heading', { name: 'Add a response' });

    await user.type(screen.getByLabelText('What I did or said, as facts'), 'Raised it in our 1:1');
    await user.click(screen.getByLabelText('honesty'));
    await user.type(screen.getByLabelText('New tag'), 'Stayed calm');
    expect(screen.getByLabelText('Its group')).toHaveValue('self-control');
    await user.click(screen.getByRole('button', { name: 'Add tag' }));
    await user.selectOptions(screen.getByLabelText('Status'), 'Reported');
    await user.type(screen.getByLabelText('Reported or escalated to'), 'My manager');
    await user.click(screen.getByRole('radio', { name: 'Helped' }));
    await user.type(screen.getByLabelText('What I’d do differently next time'), 'Say it sooner');
    await submit(user, 'Save response');

    expect(await screen.findByText('Entry detail page')).toBeInTheDocument();
    const { url, init } = fetchCall(fetchMock, 4);
    expect(url).toMatch(/\/posts\/5\/replies$/);
    expect(init.method).toBe('POST');
    const body = sentBody(fetchMock);
    expect(body).toEqual({
      userId: ALICE.id,
      bodyText: 'Raised it in our 1:1',
      data: {
        schemaVersion: 1,
        kind: 'response',
        occurredAt: expect.any(String),
        tags: ['honesty', 'stayed-calm'],
        tagGroups: { 'stayed-calm': 'self-control' },
        status: 'reported',
        reportedTo: 'My manager',
        outcome: 'helped',
        nextTime: 'Say it sooner',
      },
    });
    expect(Math.abs(Date.parse(body.data.occurredAt) - before)).toBeLessThan(60_000);
  });

  it('asks who it went to only for reported and escalated', async () => {
    const { user } = renderPage('/entries/5/responses/new');
    await screen.findByRole('heading', { name: 'Add a response' });

    expect(screen.queryByLabelText('Reported or escalated to')).not.toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Status'), 'Escalated');
    expect(screen.getByLabelText('Reported or escalated to')).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Status'), 'Resolved');
    expect(screen.queryByLabelText('Reported or escalated to')).not.toBeInTheDocument();
  });

  it('needs what I did before saving', async () => {
    const { user, fetchMock } = renderPage('/entries/5/responses/new');
    await screen.findByRole('heading', { name: 'Add a response' });

    await submit(user, 'Save response');

    expect(screen.getByText('Describe what you did or said.')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it('adds an outcome to a saved response, sending its whole data back', async () => {
    const { user, fetchMock } = renderPage('/entries/5/responses/50/edit', jsonResponse({}));
    await screen.findByRole('heading', { name: 'Edit response' });
    expect(screen.getByLabelText('What I did or said, as facts')).toHaveValue('Snapped back');
    expect(screen.getByLabelText('anger')).toBeChecked();

    await user.click(screen.getByRole('radio', { name: 'Made it worse' }));
    await user.type(screen.getByLabelText('What I’d do differently next time'), 'Wait a day');
    await submit(user, 'Save changes');

    expect(await screen.findByText('Entry detail page')).toBeInTheDocument();
    const { url, init } = fetchCall(fetchMock, 4);
    expect(url).toMatch(/\/posts\/50$/);
    expect(init.method).toBe('PATCH');
    expect(sentBody(fetchMock)).toEqual({
      userId: ALICE.id,
      bodyText: 'Snapped back',
      data: { ...anger.data, outcome: 'made-worse', nextTime: 'Wait a day' },
    });
  });

  it('keeps the form and shows why a save failed', async () => {
    const { user } = renderPage(
      '/entries/5/responses/50/edit',
      jsonResponse({ detail: 'Someone else saved first' }, 409),
    );
    await screen.findByRole('heading', { name: 'Edit response' });

    await submit(user, 'Save changes');

    expect(await screen.findByRole('alert')).toHaveTextContent('Someone else saved first');
    expect(screen.getByLabelText('What I did or said, as facts')).toHaveValue('Snapped back');
  });

  it.each([
    ['an unknown entry', '/entries/7/responses/new'],
    ['an unknown response', '/entries/5/responses/99/edit'],
    ['a response to another entry', '/entries/6/responses/50/edit'],
  ])('says so for %s', async (_, path) => {
    renderPage(path);

    expect(await screen.findByRole('heading', { name: 'Entry not found' })).toBeInTheDocument();
  });
});

describe('ResponsePage screenshots', () => {
  beforeEach(() => {
    setCurrentUser(ALICE);
  });

  it('attaches the picked screenshots to the new response', async () => {
    const { user, fetchMock } = renderPage(
      '/entries/5/responses/new',
      jsonResponse(replyJson(diaryResponse({ id: 77, entryId: 5 })), 201),
      jsonResponse(attachment(), 201),
    );
    await user.type(await screen.findByLabelText('What I did or said, as facts'), 'Reported it');
    await user.upload(screen.getByLabelText('Choose screenshots'), [pngFile('report.png')]);
    await screen.findByRole('list', { name: 'Screenshots to attach' });

    await submit(user, 'Save response');

    expect(await screen.findByText('Entry detail page')).toBeInTheDocument();
    expect(fetchCall(fetchMock, 4).url).toMatch(/\/posts\/5\/replies$/);
    expect(fetchCall(fetchMock, 5).url).toMatch(/\/posts\/77\/attachments$/);
  });

  it('attaches to the response being edited, and keeps it if an upload fails', async () => {
    const { user, fetchMock } = renderPage(
      '/entries/5/responses/50/edit',
      jsonResponse(replyJson(anger)),
      jsonResponse({ detail: 'Database busy' }, 503),
    );
    await user.upload(await screen.findByLabelText('Choose screenshots'), [pngFile('a.png')]);
    await screen.findByRole('list', { name: 'Screenshots to attach' });

    await submit(user, 'Save changes');

    expect(await screen.findByRole('heading', { name: 'Changes saved' })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'The response is saved, but 1 screenshot isn’t: Database busy',
    );
    expect(fetchCall(fetchMock, 5).url).toMatch(/\/posts\/50\/attachments$/);
    expect(screen.getByRole('link', { name: 'Open the entry' })).toHaveAttribute(
      'href',
      '/entries/5',
    );
  });
});
