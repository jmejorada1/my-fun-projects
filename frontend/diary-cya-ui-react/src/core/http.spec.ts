import { describe, expect, it } from 'vitest';
import { fetchCall, jsonResponse, stubFetch } from '../test/fetch';
import { ALICE } from '../test/fixtures';
import { DEFAULT_API_BASE_URL } from './config';
import { AppHttpError, apiBlob, apiRequest } from './http';
import { setCurrentUser } from './session';

async function failureOf(promise: Promise<unknown>): Promise<AppHttpError> {
  const error = await promise.then(
    () => null,
    (err: unknown) => err,
  );
  expect(error).toBeInstanceOf(AppHttpError);
  return error as AppHttpError;
}

describe('apiRequest', () => {
  it('sends X-Domain to the configured API, without X-User-Id when logged out', async () => {
    const fetchMock = stubFetch(jsonResponse({ ok: true }));

    const result = await apiRequest('/things');

    const { url, init } = fetchCall(fetchMock);
    expect(url).toBe(`${DEFAULT_API_BASE_URL}/things`);
    expect(init.method).toBe('GET');
    expect(init.headers).toEqual({ 'X-Domain': 'diary/cya' });
    expect(init.body).toBeUndefined();
    expect(result).toEqual({ ok: true });
  });

  it('adds X-User-Id once someone is logged in', async () => {
    setCurrentUser(ALICE);
    const fetchMock = stubFetch(jsonResponse({}));

    await apiRequest('/things');

    expect(fetchCall(fetchMock).init.headers).toEqual({
      'X-Domain': 'diary/cya',
      'X-User-Id': '7',
    });
  });

  it('sends a body as JSON', async () => {
    const fetchMock = stubFetch(jsonResponse({ id: 1 }, 201));

    await apiRequest('/things', { method: 'POST', body: { name: 'x' } });

    const { init } = fetchCall(fetchMock);
    expect(init.method).toBe('POST');
    expect(init.body).toBe('{"name":"x"}');
    expect(init.headers).toEqual({ 'X-Domain': 'diary/cya', 'Content-Type': 'application/json' });
  });

  it('sends a form as multipart, leaving its Content-Type to fetch', async () => {
    const fetchMock = stubFetch(jsonResponse({ id: 1 }, 201));
    const form = new FormData();
    form.append('file', new File(['x'], 'a.png'));

    await apiRequest('/posts/1/attachments', { method: 'POST', form });

    const { init } = fetchCall(fetchMock);
    expect(init.body).toBe(form);
    expect(init.headers).toEqual({ 'X-Domain': 'diary/cya' });
  });

  it('returns a response body as bytes, with the same headers', async () => {
    setCurrentUser(ALICE);
    const fetchMock = stubFetch(new Response(new Uint8Array([1, 2, 3])));

    const blob = await apiBlob('/attachments/3/content');

    expect(new Uint8Array(await blob.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
    expect(fetchCall(fetchMock).init.headers).toEqual({
      'X-Domain': 'diary/cya',
      'X-User-Id': String(ALICE.id),
    });
  });

  it('maps a failed bytes request like any other', async () => {
    stubFetch(jsonResponse({ detail: 'Attachment 3 not found' }, 404));

    const error = await failureOf(apiBlob('/attachments/3/content'));

    expect(error.message).toBe('Attachment 3 not found');
    expect(error.status).toBe(404);
  });

  it('returns undefined for 204 No Content', async () => {
    stubFetch(new Response(null, { status: 204 }));

    await expect(apiRequest('/things/1', { method: 'DELETE' })).resolves.toBeUndefined();
  });

  it("maps a ProblemDetail to the backend's message and field errors", async () => {
    stubFetch(
      jsonResponse(
        { detail: 'Validation failed', errors: { email: 'must be a valid email' } },
        400,
      ),
    );

    const error = await failureOf(apiRequest('/things'));

    expect(error.message).toBe('Validation failed');
    expect(error.status).toBe(400);
    expect(error.fieldErrors).toEqual({ email: 'must be a valid email' });
  });

  it('falls back to the status when the error body has no detail', async () => {
    stubFetch(new Response('<html>Bad gateway</html>', { status: 502 }));

    const error = await failureOf(apiRequest('/things'));

    expect(error.message).toBe('Request failed (502).');
    expect(error.status).toBe(502);
    expect(error.fieldErrors).toBeUndefined();
  });

  it('reports an unreachable server as status 0', async () => {
    stubFetch(new TypeError('Failed to fetch'));

    const error = await failureOf(apiRequest('/things'));

    expect(error.status).toBe(0);
    expect(error.message).toBe('Could not reach the server. Check that the stack is running.');
  });
});
