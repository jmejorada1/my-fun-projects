import { beforeEach, describe, expect, it, vi } from 'vitest';
import { jsonResponse, stubFetch } from '../test/fetch';

// The base URL is module state, so each test loads a fresh copy of the module.
async function freshConfig() {
  return import('./config');
}

describe('loadApiConfig', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it('uses the default before config is loaded', async () => {
    const { getApiBaseUrl, DEFAULT_API_BASE_URL } = await freshConfig();
    expect(getApiBaseUrl()).toBe(DEFAULT_API_BASE_URL);
    expect(DEFAULT_API_BASE_URL).toBe('http://localhost:8080');
  });

  it('reads apiBaseUrl from /config.json', async () => {
    const fetchMock = stubFetch(jsonResponse({ apiBaseUrl: 'http://api.test:9000' }));
    const { getApiBaseUrl, loadApiConfig } = await freshConfig();

    await loadApiConfig();

    expect(fetchMock).toHaveBeenCalledWith('/config.json');
    expect(getApiBaseUrl()).toBe('http://api.test:9000');
  });

  it('keeps the default when /config.json is missing', async () => {
    stubFetch(new Response('not found', { status: 404 }));
    const { getApiBaseUrl, loadApiConfig, DEFAULT_API_BASE_URL } = await freshConfig();

    await loadApiConfig();

    expect(getApiBaseUrl()).toBe(DEFAULT_API_BASE_URL);
  });

  it('keeps the default when config.json has no apiBaseUrl', async () => {
    stubFetch(jsonResponse({}));
    const { getApiBaseUrl, loadApiConfig, DEFAULT_API_BASE_URL } = await freshConfig();

    await loadApiConfig();

    expect(getApiBaseUrl()).toBe(DEFAULT_API_BASE_URL);
  });

  it('keeps the default when the fetch fails or the body is not JSON', async () => {
    stubFetch(new TypeError('network down'), new Response('<html>', { status: 200 }));
    const { getApiBaseUrl, loadApiConfig, DEFAULT_API_BASE_URL } = await freshConfig();

    await loadApiConfig();
    await loadApiConfig();

    expect(getApiBaseUrl()).toBe(DEFAULT_API_BASE_URL);
  });
});
