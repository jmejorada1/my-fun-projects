import { describe, expect, it } from 'vitest';
import { DEFAULT_API_BASE_URL } from '../core/config';
import { fetchCall, jsonResponse, stubFetch } from '../test/fetch';
import { pageResponse } from '../test/fixtures';
import { createTopLevelPost, deletePost, listAllPostsByUser } from './posts';

describe('posts API', () => {
  it("loads every page of the user's posts", async () => {
    const fetchMock = stubFetch(pageResponse([{ id: 1 }], 0, 2), pageResponse([{ id: 2 }], 1, 2));

    const posts = await listAllPostsByUser(5);

    expect(posts.map((p) => p.id)).toEqual([1, 2]);
    expect(fetchCall(fetchMock, 0).url).toBe(
      `${DEFAULT_API_BASE_URL}/users/5/posts?page=0&size=100&sort=id`,
    );
    expect(fetchCall(fetchMock, 1).url).toBe(
      `${DEFAULT_API_BASE_URL}/users/5/posts?page=1&size=100&sort=id`,
    );
  });

  it('creates a top-level post on the person', async () => {
    const fetchMock = stubFetch(jsonResponse({ id: 1 }, 201));

    await createTopLevelPost(10, 5, 'What happened', { kind: 'entry' });

    const { url, init } = fetchCall(fetchMock);
    expect(url).toBe(`${DEFAULT_API_BASE_URL}/resources/10/posts`);
    expect(init.method).toBe('POST');
    expect(JSON.parse(String(init.body))).toEqual({
      userId: 5,
      bodyText: 'What happened',
      data: { kind: 'entry' },
    });
  });

  it('deletes a post', async () => {
    const fetchMock = stubFetch(new Response(null, { status: 204 }));

    await deletePost(3);

    const { url, init } = fetchCall(fetchMock);
    expect(url).toBe(`${DEFAULT_API_BASE_URL}/posts/3`);
    expect(init.method).toBe('DELETE');
  });
});
