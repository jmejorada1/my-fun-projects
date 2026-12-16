import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';
import { setCurrentUser } from '../../core/session';
import { fetchCall, jsonResponse, stubFetch } from '../../test/fetch';
import {
  ALEX,
  ALICE,
  FAMILY,
  MOM,
  SAM,
  WORK,
  diaryResponses,
  pageResponse,
  resourceJson,
} from '../../test/fixtures';
import { LogEntryPage } from './LogEntryPage';

const JO = { id: 13, displayName: 'Jo Park', context: WORK };
const created = () => jsonResponse({ id: 99 }, 201);
const conflict = () => jsonResponse({ detail: 'Name taken' }, 409);

function renderLogEntry(...more: Response[]) {
  const fetchMock = stubFetch(...diaryResponses({ people: [ALEX, SAM, MOM, JO] }), ...more);
  render(
    <MemoryRouter initialEntries={['/entries/new']}>
      <Routes>
        <Route path="/entries/new" element={<LogEntryPage />} />
        <Route path="/" element={<p>Timeline page</p>} />
      </Routes>
    </MemoryRouter>,
  );
  return { user: userEvent.setup(), fetchMock };
}

const save = (user: UserEvent) => user.click(screen.getByRole('button', { name: 'Save entry' }));
const sentBody = (fetchMock: ReturnType<typeof stubFetch>, n: number) =>
  JSON.parse(String(fetchCall(fetchMock, n).init.body));

/** Types into a picker and picks the first match. */
async function pick(user: UserEvent, label: string, name: string) {
  const input = screen.getByLabelText(label);
  await user.type(input, name);
  const matches = input.parentElement as HTMLElement;
  await user.click(within(matches).getByRole('button', { name: new RegExp(name) }));
}

describe('LogEntryPage', () => {
  beforeEach(() => {
    setCurrentUser(ALICE);
  });

  it('saves with only the three required fields and returns to the timeline', async () => {
    const before = Date.now();
    const { user, fetchMock } = renderLogEntry(created());
    await pick(user, 'Who did it', 'Alex');
    await user.type(screen.getByLabelText('What happened, as facts'), '  Rejected the PR  ');

    await save(user);

    expect(await screen.findByText('Timeline page')).toBeInTheDocument();
    const { url, init } = fetchCall(fetchMock, 3);
    expect(url).toMatch(/\/resources\/10\/posts$/);
    expect(init.method).toBe('POST');
    const body = sentBody(fetchMock, 3);
    expect(body).toEqual({
      userId: ALICE.id,
      bodyText: 'Rejected the PR',
      data: {
        schemaVersion: 1,
        kind: 'entry',
        occurredAt: expect.any(String),
        categories: [],
        involvedIds: [],
        witnessIds: [],
        quotes: [],
      },
    });
    const occurredAt = Date.parse(body.data.occurredAt);
    expect(Math.abs(occurredAt - before)).toBeLessThan(60_000);
  });

  it('asks for the required fields before saving', async () => {
    const { user, fetchMock } = renderLogEntry();
    await screen.findByLabelText('Who did it');
    expect(screen.queryByText('Describe what happened.')).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('When it happened'), { target: { value: '' } });
    await user.type(screen.getByLabelText('What happened, as facts'), '   ');
    await save(user);

    expect(screen.getByText('Pick the person this entry is about.')).toBeInTheDocument();
    expect(screen.getByText('Describe what happened.')).toBeInTheDocument();
    expect(screen.getByText('Enter when it happened.')).toBeInTheDocument();
    expect(screen.getByLabelText('What happened, as facts')).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('saves every field of a full, back-dated entry', async () => {
    const { user, fetchMock } = renderLogEntry(created());
    await pick(user, 'Who did it', 'Alex');
    await user.type(screen.getByLabelText('What happened, as facts'), 'Shouted at me');
    fireEvent.change(screen.getByLabelText('When it happened'), {
      target: { value: '2026-11-18T09:15' },
    });
    await user.selectOptions(screen.getByLabelText('Setting'), 'meeting');
    await user.click(screen.getByRole('checkbox', { name: 'Hostile, aggressive or demeaning' }));
    await user.click(screen.getByRole('checkbox', { name: /Overlooked/ }));
    await user.click(screen.getByRole('checkbox', { name: /Overlooked/ }));
    await user.click(screen.getByRole('radio', { name: '4' }));
    await user.selectOptions(screen.getByLabelText('How I know'), 'secondhand');
    await pick(user, 'Who told me', 'Mom');
    await pick(user, 'Others involved', 'Sam');
    await pick(user, 'Witnesses', 'Jo');
    await user.type(
      screen.getByLabelText('Exact words, one quote per line'),
      'Start over{Enter}{Enter}No',
    );
    await user.click(screen.getByRole('radio', { name: 'No' }));
    await user.type(screen.getByLabelText('Impact on my work, career or wellbeing'), 'Lost a day');
    await user.type(screen.getByLabelText('How it made me feel'), 'Angry');

    await save(user);

    await screen.findByText('Timeline page');
    const { data } = sentBody(fetchMock, 3);
    expect(data).toEqual({
      schemaVersion: 1,
      kind: 'entry',
      occurredAt: expect.stringMatching(/^2026-11-18T09:15:00[+-]\d{2}:\d{2}$/),
      setting: 'meeting',
      categories: ['hostile'],
      severity: 4,
      source: 'secondhand',
      toldById: MOM.id,
      involvedIds: [SAM.id],
      witnessIds: [JO.id],
      quotes: ['Start over', 'No'],
      actionableFeedback: false,
      impact: 'Lost a day',
      feelings: 'Angry',
    });
  });

  it('shows the chosen person, who can be changed', async () => {
    const { user } = renderLogEntry();
    await pick(user, 'Who did it', 'Alex');

    expect(screen.getByText('Alex Chen · Work')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Change' }));

    expect(screen.queryByText('Alex Chen · Work')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Who did it')).toHaveValue('');
  });

  it("doesn't offer someone already on the entry, and can remove a chosen person", async () => {
    const { user } = renderLogEntry();
    await pick(user, 'Who did it', 'Alex');
    await pick(user, 'Others involved', 'Sam');

    await user.type(screen.getByLabelText('Witnesses'), 'a');
    const witnesses = screen.getByLabelText('Witnesses').parentElement as HTMLElement;
    expect(within(witnesses).queryByRole('button', { name: /Alex|Sam/ })).not.toBeInTheDocument();
    expect(within(witnesses).getByRole('button', { name: /Jo Park/ })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Remove Sam Ortiz' }));
    expect(within(witnesses).getByRole('button', { name: /Sam/ })).toBeInTheDocument();
  });

  it('only asks who told me for a secondhand entry, and drops it otherwise', async () => {
    const { user, fetchMock } = renderLogEntry(created());
    await pick(user, 'Who did it', 'Alex');
    await user.type(screen.getByLabelText('What happened, as facts'), 'Heard about it');
    expect(screen.queryByLabelText('Who told me')).not.toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('How I know'), 'secondhand');
    await pick(user, 'Who told me', 'Mom');
    await user.selectOptions(screen.getByLabelText('How I know'), 'firsthand');
    await save(user);

    await screen.findByText('Timeline page');
    expect(sentBody(fetchMock, 3).data).toMatchObject({ source: 'firsthand' });
    expect(sentBody(fetchMock, 3).data).not.toHaveProperty('toldById');
  });

  it('adds a new person inline, retrying a taken name with a suffix', async () => {
    const newAlex = { id: 20, displayName: 'Alex', context: FAMILY };
    const { user, fetchMock } = renderLogEntry(
      conflict(),
      jsonResponse(resourceJson(newAlex), 201),
      created(),
    );
    await user.type(await screen.findByLabelText('Who did it'), 'Alex');

    await user.selectOptions(screen.getByLabelText('Context for Alex'), String(FAMILY.id));
    await user.click(screen.getByRole('button', { name: 'Add' }));

    expect(await screen.findByText('Alex · Family')).toBeInTheDocument();
    expect(sentBody(fetchMock, 3)).toEqual({
      name: 'alex',
      displayName: 'Alex',
      categoryId: FAMILY.id,
    });
    expect(sentBody(fetchMock, 4).name).toBe('alex-2');

    await user.type(screen.getByLabelText('What happened, as facts'), 'Snapped at dinner');
    await save(user);
    await screen.findByText('Timeline page');
    expect(fetchCall(fetchMock, 5).url).toMatch(/\/resources\/20\/posts$/);
  });

  it('offers no add for a name that already exists', async () => {
    const { user } = renderLogEntry();

    await user.type(await screen.findByLabelText('Who did it'), 'alex chen');

    expect(screen.queryByRole('button', { name: 'Add' })).not.toBeInTheDocument();
  });

  it('asks for a context before adding a person', async () => {
    const { user, fetchMock } = renderLogEntry();
    await user.type(await screen.findByLabelText('Who did it'), 'Pat');

    await user.click(screen.getByRole('button', { name: 'Add' }));

    expect(screen.getByRole('alert')).toHaveTextContent('Pick a context for the new person.');
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('shows why adding a person failed', async () => {
    const { user } = renderLogEntry(jsonResponse({ detail: 'Context not found' }, 404));
    await user.type(await screen.findByLabelText('Who did it'), 'Pat');
    await user.selectOptions(screen.getByLabelText('Context for Pat'), String(WORK.id));

    await user.click(screen.getByRole('button', { name: 'Add' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Context not found');
    expect(screen.getByRole('button', { name: 'Add' })).toBeEnabled();
  });

  it('shows "Adding…" while the person is created', async () => {
    let respond: (response: Response) => void = () => {};
    const { user, fetchMock } = renderLogEntry();
    fetchMock.mockReturnValueOnce(new Promise((resolve) => (respond = resolve)));
    await user.type(await screen.findByLabelText('Who did it'), 'Pat');
    await user.selectOptions(screen.getByLabelText('Context for Pat'), String(WORK.id));

    await user.click(screen.getByRole('button', { name: 'Add' }));

    expect(screen.getByRole('button', { name: 'Adding…' })).toBeDisabled();
    respond(jsonResponse(resourceJson({ id: 30, displayName: 'Pat', context: WORK }), 201));
    expect(await screen.findByText('Pat · Work')).toBeInTheDocument();
  });

  it('keeps the form and shows why a save failed', async () => {
    const { user } = renderLogEntry(jsonResponse({ detail: 'Validation failed' }, 400));
    await pick(user, 'Who did it', 'Alex');
    await user.type(screen.getByLabelText('What happened, as facts'), 'Rejected the PR');

    await save(user);

    expect(await screen.findByRole('alert')).toHaveTextContent('Validation failed');
    expect(screen.getByLabelText('What happened, as facts')).toHaveValue('Rejected the PR');
    expect(screen.getByRole('button', { name: 'Save entry' })).toBeEnabled();
  });

  it('shows "Saving…" and ignores clicks while saving', async () => {
    let respond: (response: Response) => void = () => {};
    const { user, fetchMock } = renderLogEntry();
    fetchMock.mockReturnValueOnce(new Promise((resolve) => (respond = resolve)));
    await pick(user, 'Who did it', 'Alex');
    await user.type(screen.getByLabelText('What happened, as facts'), 'Rejected the PR');

    await save(user);
    expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled();

    respond(created());
    expect(await screen.findByText('Timeline page')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it('shows why people could not load', async () => {
    stubFetch(jsonResponse({ detail: 'Server error' }, 500), jsonResponse([]), pageResponse([]));
    render(
      <MemoryRouter>
        <LogEntryPage />
      </MemoryRouter>,
    );

    expect(await screen.findByRole('alert')).toHaveTextContent('Server error');
  });

  it('renders a person name containing markup as text', async () => {
    const markup = '<img src=x onerror=alert(1)>';
    stubFetch(
      pageResponse([resourceJson({ ...ALEX, displayName: markup })]),
      jsonResponse([WORK]),
      pageResponse([]),
    );
    render(
      <MemoryRouter>
        <LogEntryPage />
      </MemoryRouter>,
    );
    const user = userEvent.setup();

    await user.type(screen.getByLabelText('Who did it'), '<img');

    expect(await screen.findByRole('button', { name: `${markup} Work` })).toBeInTheDocument();
    expect(document.querySelector('img')).toBeNull();
  });
});
