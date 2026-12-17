import { getApiBaseUrl } from './config';
import { getCurrentUser } from './session';

/** The diary's one domain. Every posts endpoint is scoped by it. */
export const DIARY_DOMAIN = 'diary/cya';

/** Shape of the backend's RFC 7807 ProblemDetail error body. */
interface ProblemDetail {
  detail?: string;
  errors?: Record<string, string>;
}

/** Every failed request becomes one of these, with a message fit to show the user. */
export class AppHttpError extends Error {
  readonly status: number;
  readonly fieldErrors?: Record<string, string>;

  constructor(message: string, status: number, fieldErrors?: Record<string, string>) {
    super(message);
    this.status = status;
    this.fieldErrors = fieldErrors;
  }
}

/** The backend's message for a failed request, or `fallback` for anything else. */
export function messageOf(err: unknown, fallback: string): string {
  return err instanceof AppHttpError ? err.message : fallback;
}

export interface ApiRequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  /** Sent as JSON. */
  body?: unknown;
}

/**
 * The only way the app calls the posts API. Adds `X-Domain`, and `X-User-Id`
 * once someone is logged in.
 */
export async function apiRequest<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = { 'X-Domain': DIARY_DOMAIN };
  const user = getCurrentUser();
  if (user) {
    headers['X-User-Id'] = String(user.id);
  }
  const init: RequestInit = { method: options.method ?? 'GET', headers };
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(options.body);
  }

  const response = await send(`${getApiBaseUrl()}${path}`, init);
  if (!response.ok) {
    throw await toAppHttpError(response);
  }
  return (response.status === 204 ? undefined : await response.json()) as T;
}

async function send(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch {
    throw new AppHttpError('Could not reach the server. Check that the stack is running.', 0);
  }
}

async function toAppHttpError(response: Response): Promise<AppHttpError> {
  const problem = (await response.json().catch(() => null)) as ProblemDetail | null;
  const message = problem?.detail ?? `Request failed (${response.status}).`;
  return new AppHttpError(message, response.status, problem?.errors);
}
