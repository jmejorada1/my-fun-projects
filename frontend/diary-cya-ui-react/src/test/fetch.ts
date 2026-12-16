import { vi } from 'vitest';

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** Replaces global fetch for one test; the config's `unstubGlobals` restores it. */
export function stubFetch(...responses: (Response | Error)[]) {
  const fetchMock = vi.fn<typeof fetch>();
  for (const response of responses) {
    if (response instanceof Error) {
      fetchMock.mockRejectedValueOnce(response);
    } else {
      fetchMock.mockResolvedValueOnce(response);
    }
  }
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

/** The URL and init of the nth fetch call. */
export function fetchCall(fetchMock: ReturnType<typeof stubFetch>, n = 0) {
  const [url, init] = fetchMock.mock.calls[n]!;
  return { url: String(url), init: init ?? {} };
}
