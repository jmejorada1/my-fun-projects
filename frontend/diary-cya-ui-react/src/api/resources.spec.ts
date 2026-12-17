import { describe, expect, it } from 'vitest';
import { DEFAULT_API_BASE_URL } from '../core/config';
import { AppHttpError } from '../core/http';
import { fetchCall, jsonResponse, stubFetch } from '../test/fetch';
import { ALEX, SAM, WORK, pageResponse, resourceJson } from '../test/fixtures';
import { createPerson, listAllPeople, listContexts } from './resources';

const conflict = () => jsonResponse({ detail: 'Name taken' }, 409);
const sentName = (fetchMock: ReturnType<typeof stubFetch>, n: number) =>
  JSON.parse(String(fetchCall(fetchMock, n).init.body)).name;

describe('resources API', () => {
  it('loads every page of people, 100 at a time, as Person', async () => {
    const fetchMock = stubFetch(
      pageResponse([resourceJson(ALEX)], 0, 2),
      pageResponse([resourceJson(SAM)], 1, 2),
    );

    const people = await listAllPeople();

    expect(people).toEqual([ALEX, SAM]);
    expect(fetchCall(fetchMock, 0).url).toBe(
      `${DEFAULT_API_BASE_URL}/resources?page=0&size=100&sort=id`,
    );
    expect(fetchCall(fetchMock, 1).url).toBe(
      `${DEFAULT_API_BASE_URL}/resources?page=1&size=100&sort=id`,
    );
  });

  it('lists the contexts', async () => {
    const fetchMock = stubFetch(jsonResponse([WORK]));

    expect(await listContexts()).toEqual([WORK]);
    expect(fetchCall(fetchMock).url).toBe(`${DEFAULT_API_BASE_URL}/resource-categories`);
  });

  it('creates a person with a slug name', async () => {
    const fetchMock = stubFetch(jsonResponse(resourceJson(ALEX), 201));

    const person = await createPerson('Alex Chen', WORK.id);

    expect(person).toEqual(ALEX);
    const { url, init } = fetchCall(fetchMock);
    expect(url).toBe(`${DEFAULT_API_BASE_URL}/resources`);
    expect(init.method).toBe('POST');
    expect(JSON.parse(String(init.body))).toEqual({
      name: 'alex-chen',
      displayName: 'Alex Chen',
      categoryId: WORK.id,
    });
  });

  it('retries a slug conflict with -2, then -3', async () => {
    const fetchMock = stubFetch(conflict(), conflict(), jsonResponse(resourceJson(ALEX), 201));

    const person = await createPerson('Alex Chen', WORK.id);

    expect(person.id).toBe(ALEX.id);
    expect([0, 1, 2].map((n) => sentName(fetchMock, n))).toEqual([
      'alex-chen',
      'alex-chen-2',
      'alex-chen-3',
    ]);
  });

  it('gives up after 20 conflicting names', async () => {
    const fetchMock = stubFetch(...Array.from({ length: 21 }, conflict));

    const error = await createPerson('Alex', WORK.id).catch((err: unknown) => err);

    expect(error).toBeInstanceOf(AppHttpError);
    expect((error as AppHttpError).status).toBe(409);
    expect(fetchMock).toHaveBeenCalledTimes(20);
    expect(sentName(fetchMock, 19)).toBe('alex-20');
  });

  it('does not retry other errors', async () => {
    const fetchMock = stubFetch(jsonResponse({ detail: 'Bad category' }, 400));

    await expect(createPerson('Alex', WORK.id)).rejects.toThrow('Bad category');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
