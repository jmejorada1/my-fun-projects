import { describe, expect, it } from 'vitest';
import { DEFAULT_API_BASE_URL } from '../core/config';
import { fetchCall, jsonResponse, stubFetch } from '../test/fetch';
import { ALICE } from '../test/fixtures';
import { findUserByUsername, registerUser } from './users';

describe('users API', () => {
  it('finds a user by username, encoding it into the path', async () => {
    const fetchMock = stubFetch(jsonResponse(ALICE));

    const user = await findUserByUsername('a/b c');

    expect(user).toEqual(ALICE);
    const { url, init } = fetchCall(fetchMock);
    expect(url).toBe(`${DEFAULT_API_BASE_URL}/dev/users/by-username/a%2Fb%20c`);
    expect(init.method).toBe('GET');
  });

  it('registers a user', async () => {
    const fetchMock = stubFetch(jsonResponse(ALICE, 201));

    const user = await registerUser('alice', 'alice@example.com');

    expect(user).toEqual(ALICE);
    const { url, init } = fetchCall(fetchMock);
    expect(url).toBe(`${DEFAULT_API_BASE_URL}/dev/users`);
    expect(init.method).toBe('POST');
    expect(JSON.parse(String(init.body))).toEqual({
      username: 'alice',
      email: 'alice@example.com',
    });
  });
});
