import { TestBed } from '@angular/core/testing';
import { API_BASE_URL, ApiConfigService, loadApiConfig } from './api-config';

describe('loadApiConfig', () => {
  let apiConfig: ApiConfigService;

  beforeEach(() => {
    apiConfig = TestBed.inject(ApiConfigService);
  });

  afterEach(() => vi.unstubAllGlobals());

  function stubFetch(impl: () => Promise<Response>): ReturnType<typeof vi.fn> {
    const fetchMock = vi.fn(impl);
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
  }

  const load = () => TestBed.runInInjectionContext(() => loadApiConfig());

  it('uses the apiBaseUrl from /config.json', async () => {
    const fetchMock = stubFetch(async () =>
      Response.json({ apiBaseUrl: 'http://api.example:9000' }),
    );

    await load();

    expect(fetchMock).toHaveBeenCalledWith('/config.json');
    expect(apiConfig.baseUrl()).toBe('http://api.example:9000');
  });

  it('keeps the default when /config.json is missing', async () => {
    stubFetch(async () => new Response('Not Found', { status: 404 }));

    await load();

    expect(apiConfig.baseUrl()).toBe(API_BASE_URL);
  });

  it('keeps the default when /config.json has no apiBaseUrl', async () => {
    stubFetch(async () => Response.json({}));

    await load();

    expect(apiConfig.baseUrl()).toBe(API_BASE_URL);
  });

  it('keeps the default when the fetch fails', async () => {
    stubFetch(async () => {
      throw new TypeError('network down');
    });

    await load();

    expect(apiConfig.baseUrl()).toBe(API_BASE_URL);
  });

  it('keeps the default when /config.json is not valid JSON', async () => {
    stubFetch(async () => new Response('<html>', { status: 200 }));

    await load();

    expect(apiConfig.baseUrl()).toBe(API_BASE_URL);
  });
});
