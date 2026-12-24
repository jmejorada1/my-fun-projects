import { type APIRequestContext, type APIResponse, expect, test } from '@playwright/test';
import { uniqueName } from './support/api.ts';
import { API_URL } from './support/env.ts';

const IMDB = { 'X-Domain': 'imdb/bigotry' };

async function json<T>(pending: Promise<APIResponse>): Promise<T> {
  const response = await pending;
  expect(response.ok(), `${response.url()}: ${await response.text()}`).toBe(true);
  return (await response.json()) as T;
}

async function imdbPost(request: APIRequestContext, data: object) {
  const username = uniqueName('e2e-imdb').replace(' ', '-');
  const user = await json<{ id: number }>(
    request.post(`${API_URL}/dev/users`, {
      headers: IMDB,
      data: { username, email: `${username}@example.com` },
    }),
  );
  const headers = { ...IMDB, 'X-User-Id': String(user.id) };
  const categories = await json<{ id: number; name: string }[]>(
    request.get(`${API_URL}/resource-categories`, { headers }),
  );
  const movie = categories.find((c) => c.name === 'movie')!;
  const title = uniqueName('e2e title');
  const resource = await json<{ id: number }>(
    request.post(`${API_URL}/resources`, {
      headers,
      data: { name: title.replace(' ', '-'), displayName: title, categoryId: movie.id },
    }),
  );
  const post = await json<{ id: number }>(
    request.post(`${API_URL}/resources/${resource.id}/posts`, {
      headers,
      data: { userId: user.id, bodyText: 'Original take', data },
    }),
  );
  return { userId: user.id, postId: post.id, headers };
}

// Phase 5 manual check 3, at the API: the IMDB app has no edit screen, so this
// sends the PATCH a client that predates `data` sends: userId and bodyText only.
test('a PATCH without data keeps an IMDB post’s data, and records a revision', async ({
  request,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'API only: one run is enough.');
  const data = { imdbId: 'tt0000001', note: 'kept' };
  const { userId, postId, headers } = await imdbPost(request, data);

  const updated = await json<{ bodyText: string; data: unknown; revision: number }>(
    request.patch(`${API_URL}/posts/${postId}`, {
      headers,
      data: { userId, bodyText: 'Edited take' },
    }),
  );

  expect(updated).toMatchObject({ bodyText: 'Edited take', data, revision: 2 });
  const revisions = await json<{ bodyText: string; data: unknown }[]>(
    request.get(`${API_URL}/posts/${postId}/revisions`, { headers }),
  );
  expect(revisions).toEqual([expect.objectContaining({ bodyText: 'Original take', data })]);
});
