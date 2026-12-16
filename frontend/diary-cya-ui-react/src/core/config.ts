/** Used when /config.json is absent (`npm run dev`, tests). */
export const DEFAULT_API_BASE_URL = 'http://localhost:8080';

let apiBaseUrl = DEFAULT_API_BASE_URL;

/** The posts API's base URL: from /config.json once `loadApiConfig` has run. */
export function getApiBaseUrl(): string {
  return apiBaseUrl;
}

interface RuntimeApiConfig {
  apiBaseUrl?: string;
}

/** Runs once before the first render, so one image can target any backend. */
export async function loadApiConfig(): Promise<void> {
  try {
    const res = await fetch('/config.json');
    const config: RuntimeApiConfig = res.ok ? await res.json() : {};
    if (config.apiBaseUrl) {
      apiBaseUrl = config.apiBaseUrl;
    }
  } catch {
    // No readable /config.json: keep the default.
  }
}
