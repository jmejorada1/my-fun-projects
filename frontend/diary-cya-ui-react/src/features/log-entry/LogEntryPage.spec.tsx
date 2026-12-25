import { fireEvent, render, screen } from '@testing-library/react';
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
  attachment,
  diaryEntry,
  diaryResponse,
  diaryResponses,
  pageResponse,
  postJson,
  replyJson,
  pngFile,
  resourceJson,
} from '../../test/fixtures';
import { LogEntryPage } from './LogEntryPage';

const JO = { id: 13, displayName: 'Jo Park', context: WORK };
const created = () => jsonResponse({ id: 99 }, 201);
const conflict = () => jsonResponse({ detail: 'Name taken' }, 409);

function renderLogEntry(...more: Response[]) {
  return renderWithPosts([], ...more);
}

function renderWithPosts(posts: unknown[], ...more: Response[]) {
  const fetchMock = stubFetch(...diaryResponses({ people: [ALEX, SAM, MOM, JO], posts }), ...more);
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
  const input = screen.getByRole('textbox', { name: label });
  await user.type(input, name);
  await user.click(await screen.findByRole('option', { name: new RegExp(name) }));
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
    const { url, init } = fetchCall(fetchMock, 4);
    expect(url).toMatch(/\/resources\/10\/posts$/);
    expect(init.method).toBe('POST');
    const body = sentBody(fetchMock, 4);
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

    expect(screen.getByLabelText('Who did it')).toHaveAccessibleDescription(
      'Pick the person this entry is about.',
    );
    expect(screen.getByText('Describe what happened.')).toBeInTheDocument();
    expect(screen.getByText('Enter when it happened.')).toBeInTheDocument();
    expect(screen.getByLabelText('What happened, as facts')).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    expect(fetchMock).toHaveBeenCalledTimes(4);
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
    const { data } = sentBody(fetchMock, 4);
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
    expect(screen.queryByRole('option', { name: /Alex|Sam/ })).not.toBeInTheDocument();
    expect(screen.getByRole('option', { name: /Jo Park/ })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Remove Sam Ortiz' }));
    await user.type(screen.getByRole('textbox', { name: 'Witnesses' }), 'm');
    expect(await screen.findByRole('option', { name: /Sam/ })).toBeInTheDocument();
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
    expect(sentBody(fetchMock, 4).data).toMatchObject({ source: 'firsthand' });
    expect(sentBody(fetchMock, 4).data).not.toHaveProperty('toldById');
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
    expect(sentBody(fetchMock, 4)).toEqual({
      name: 'alex',
      displayName: 'Alex',
      categoryId: FAMILY.id,
    });
    expect(sentBody(fetchMock, 5).name).toBe('alex-2');

    await user.type(screen.getByLabelText('What happened, as facts'), 'Snapped at dinner');
    await save(user);
    await screen.findByText('Timeline page');
    expect(fetchCall(fetchMock, 6).url).toMatch(/\/resources\/20\/posts$/);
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
    expect(fetchMock).toHaveBeenCalledTimes(4);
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
    expect(fetchMock).toHaveBeenCalledTimes(5);
  });

  it('shows why people could not load', async () => {
    stubFetch(
      jsonResponse({ detail: 'Server error' }, 500),
      jsonResponse([]),
      pageResponse([]),
      pageResponse([]),
    );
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
      pageResponse([]),
    );
    render(
      <MemoryRouter>
        <LogEntryPage />
      </MemoryRouter>,
    );
    const user = userEvent.setup();

    const picker = screen.getByRole('textbox', { name: 'Who did it' });
    await user.type(picker, '<img');

    expect(await screen.findByRole('option', { name: markup })).toBeInTheDocument();
    expect(document.querySelector('img')).toBeNull();
  });

  describe('"My response"', () => {
    async function fillEntry(user: UserEvent) {
      await pick(user, 'Who did it', 'Alex');
      await user.type(screen.getByLabelText('What happened, as facts'), 'Rejected the PR');
      await user.click(screen.getByText('My response'));
    }

    it('is saved as the entry’s first response, with its tags', async () => {
      const { user, fetchMock } = renderLogEntry(created(), jsonResponse({ id: 100 }, 201));
      await fillEntry(user);
      await user.type(screen.getByLabelText('What I did or said'), ' Snapped back ');
      await user.click(screen.getByLabelText('anger'));

      await save(user);

      expect(await screen.findByText('Timeline page')).toBeInTheDocument();
      const entryBody = sentBody(fetchMock, 4);
      const reply = fetchCall(fetchMock, 5);
      expect(reply.url).toMatch(/\/posts\/99\/replies$/);
      expect(reply.init.method).toBe('POST');
      expect(sentBody(fetchMock, 5)).toEqual({
        userId: ALICE.id,
        bodyText: 'Snapped back',
        data: {
          schemaVersion: 1,
          kind: 'response',
          occurredAt: entryBody.data.occurredAt,
          tags: ['anger'],
          tagGroups: {},
        },
      });
    });

    it('saves nothing extra when left empty', async () => {
      const { user, fetchMock } = renderLogEntry(created());
      await fillEntry(user);

      await save(user);

      expect(await screen.findByText('Timeline page')).toBeInTheDocument();
      expect(fetchMock).toHaveBeenCalledTimes(5);
    });

    it('needs its text once it has tags, and saves nothing', async () => {
      const { user, fetchMock } = renderLogEntry();
      await fillEntry(user);
      await user.click(screen.getByLabelText('honesty'));

      await save(user);

      expect(screen.getByText('Describe what you did, or remove its tags.')).toBeInTheDocument();
      expect(fetchMock).toHaveBeenCalledTimes(4);
    });

    it('keeps the entry and offers a retry when the response fails to save', async () => {
      const { user, fetchMock } = renderLogEntry(
        created(),
        jsonResponse({ detail: 'Database busy' }, 503),
        jsonResponse({ id: 100 }, 201),
      );
      await fillEntry(user);
      await user.type(screen.getByLabelText('What I did or said'), 'Snapped back');
      await save(user);

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'The entry is saved, but “My response” isn’t: Database busy',
      );
      expect(screen.getByText('Snapped back')).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Open the entry' })).toHaveAttribute(
        'href',
        '/entries/99',
      );

      await user.click(screen.getByRole('button', { name: 'Retry saving my response' }));

      expect(await screen.findByText('Timeline page')).toBeInTheDocument();
      expect(fetchMock).toHaveBeenCalledTimes(7);
      expect(fetchCall(fetchMock, 6).url).toMatch(/\/posts\/99\/replies$/);
      expect(sentBody(fetchMock, 6)).toEqual(sentBody(fetchMock, 5));
    });
  });

  describe('Lessons panel', () => {
    const aboutAlex = diaryEntry({ id: 1, personId: ALEX.id });
    const alexInvolved = diaryEntry({ id: 2, personId: MOM.id }, { involvedIds: [ALEX.id] });
    const lessons = Array.from({ length: 6 }, (_, i) =>
      diaryResponse(
        { id: 200 + i, entryId: i % 2 === 0 ? 1 : 2, bodyText: `Response ${i}` },
        {
          occurredAt: `2026-11-1${i}T10:00:00Z`,
          outcome: i === 5 ? 'made-worse' : 'helped',
          nextTime: `Lesson ${i}`,
        },
      ),
    );
    const posts = [
      postJson(aboutAlex),
      postJson(alexInvolved),
      ...lessons.map((r) => replyJson(r)),
    ];

    it('shows the newest five outcomes and notes for the picked person', async () => {
      const { user } = renderWithPosts(posts);
      await pick(user, 'Who did it', 'Alex');

      await user.click(screen.getByText(/Lessons from earlier incidents with Alex Chen \(6\)/));

      const items = screen.getAllByRole('listitem').filter((li) => /Lesson/.test(li.textContent!));
      expect(items.map((li) => li.textContent!.match(/Lesson \d/)![0])).toEqual([
        'Lesson 5',
        'Lesson 4',
        'Lesson 3',
        'Lesson 2',
        'Lesson 1',
      ]);
      expect(items[0]).toHaveTextContent('Made it worse');
      expect(items[0]).toHaveTextContent('What I did: Response 5');
      expect(screen.getByText('The newest 5 of 6.')).toBeInTheDocument();
    });

    it('shows nothing for a person with no lessons', async () => {
      const { user } = renderWithPosts(posts);
      await pick(user, 'Who did it', 'Jo');

      expect(screen.queryByText(/Lessons from earlier incidents/)).not.toBeInTheDocument();
    });
  });
});

describe('LogEntryPage screenshots', () => {
  beforeEach(() => {
    setCurrentUser(ALICE);
  });

  async function fillEntry(user: UserEvent) {
    await pick(user, 'Who did it', 'Alex');
    await user.type(screen.getByLabelText('What happened, as facts'), 'Rejected the PR');
  }

  const uploadedName = (fetchMock: ReturnType<typeof stubFetch>, n: number) =>
    ((fetchCall(fetchMock, n).init.body as FormData).get('file') as File).name;

  it('attaches the picked screenshots once the entry is saved', async () => {
    const { user, fetchMock } = renderLogEntry(
      created(),
      jsonResponse(attachment(), 201),
      jsonResponse(attachment(), 201),
    );
    await fillEntry(user);
    await user.upload(screen.getByLabelText('Choose screenshots'), [
      pngFile('first.png'),
      pngFile('second.png'),
    ]);
    await screen.findByRole('list', { name: 'Screenshots to attach' });

    await save(user);

    expect(await screen.findByText('Timeline page')).toBeInTheDocument();
    expect(fetchCall(fetchMock, 4).url).toMatch(/\/resources\/10\/posts$/);
    expect(fetchCall(fetchMock, 5).url).toMatch(/\/posts\/99\/attachments$/);
    expect(fetchCall(fetchMock, 5).init.method).toBe('POST');
    expect(uploadedName(fetchMock, 5)).toBe('first.png');
    expect(uploadedName(fetchMock, 6)).toBe('second.png');
  });

  it('attaches a pasted screenshot', async () => {
    const { user, fetchMock } = renderLogEntry(created(), jsonResponse(attachment(), 201));
    await fillEntry(user);

    fireEvent.paste(screen.getByLabelText('What happened, as facts'), {
      clipboardData: { files: [pngFile('image.png')] },
    });
    await screen.findByRole('list', { name: 'Screenshots to attach' });
    await save(user);

    expect(await screen.findByText('Timeline page')).toBeInTheDocument();
    expect(uploadedName(fetchMock, 5)).toBe('image.png');
  });

  it('keeps the entry and retries only the screenshots when an upload fails', async () => {
    const { user, fetchMock } = renderLogEntry(
      created(),
      jsonResponse({ detail: 'Database busy' }, 503),
      jsonResponse(attachment(), 201),
    );
    await fillEntry(user);
    await user.upload(screen.getByLabelText('Choose screenshots'), [pngFile('proof.png')]);
    await screen.findByRole('list', { name: 'Screenshots to attach' });
    await save(user);

    expect(await screen.findByRole('heading', { name: 'Entry saved' })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'The entry is saved, but 1 screenshot isn’t: Database busy',
    );
    expect(screen.getByRole('list', { name: 'Screenshots not attached yet' })).toHaveTextContent(
      'proof.png',
    );
    expect(screen.getByRole('link', { name: 'Open the entry' })).toHaveAttribute(
      'href',
      '/entries/99',
    );

    await user.click(screen.getByRole('button', { name: 'Retry uploading the screenshot' }));

    expect(await screen.findByText('Timeline page')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(7);
    expect(fetchCall(fetchMock, 6).url).toMatch(/\/posts\/99\/attachments$/);
    expect(uploadedName(fetchMock, 6)).toBe('proof.png');
  });

  it('shows a failed screenshot and a failed response together, each with its own retry', async () => {
    const { user } = renderLogEntry(
      created(),
      jsonResponse({ detail: 'Too big' }, 413),
      jsonResponse({ detail: 'Database busy' }, 503),
    );
    await fillEntry(user);
    await user.upload(screen.getByLabelText('Choose screenshots'), [pngFile('proof.png')]);
    await screen.findByRole('list', { name: 'Screenshots to attach' });
    await user.click(screen.getByText('My response'));
    await user.type(screen.getByLabelText('What I did or said'), 'Said nothing');
    await save(user);

    const alerts = await screen.findAllByRole('alert');
    expect(alerts.map((a) => a.textContent)).toEqual([
      'The entry is saved, but 1 screenshot isn’t: Too big',
      'The entry is saved, but “My response” isn’t: Database busy',
    ]);
    expect(screen.getByRole('button', { name: 'Retry uploading the screenshot' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Retry saving my response' })).toBeVisible();
  });
});
