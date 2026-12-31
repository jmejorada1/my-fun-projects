import { type APIRequestContext, type APIResponse, expect } from '@playwright/test';
import type { DiaryUser } from '../../src/core/session.ts';
import {
  type EntryInput,
  type ResponseInput,
  serializeEntry,
  serializeResponse,
} from '../../src/diary/diary-schema.ts';
import { slugify } from '../../src/diary/slug.ts';
import type { Context, Person } from '../../src/diary/timeline.ts';
import { API_URL } from './env.ts';

/** A name no other test uses, since people are shared by the whole domain. */
export function uniqueName(prefix: string): string {
  return `${prefix} ${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Seeds data straight through the posts API, for setup that isn't under
 * test. Entry data is built with the app's own schema, so it's always valid.
 */
export class DiaryApi {
  private readonly request: APIRequestContext;
  readonly user: DiaryUser;

  private constructor(request: APIRequestContext, user: DiaryUser) {
    this.request = request;
    this.user = user;
  }

  static async registerUser(request: APIRequestContext): Promise<DiaryApi> {
    const username = uniqueName('e2e').replace(' ', '-');
    const user = await send<DiaryUser>(
      request.post(`${API_URL}/dev/users`, {
        headers: domainHeaders(),
        data: { username, email: `${username}@example.com` },
      }),
    );
    return new DiaryApi(request, user);
  }

  async context(name: string): Promise<Context> {
    const contexts = await send<Context[]>(
      this.request.get(`${API_URL}/resource-categories`, { headers: this.headers() }),
    );
    const context = contexts.find((c) => c.name === name);
    expect(context, `context ${name}`).toBeDefined();
    return context!;
  }

  async createPerson(displayName: string, contextName = 'work'): Promise<Person> {
    const context = await this.context(contextName);
    const resource = await send<{ id: number; displayName: string }>(
      this.request.post(`${API_URL}/resources`, {
        headers: this.headers(),
        data: { name: slugify(displayName), displayName, categoryId: context.id },
      }),
    );
    return { id: resource.id, displayName: resource.displayName, context };
  }

  /** The slug names of every person whose display name contains `text`. */
  async personNames(text: string): Promise<string[]> {
    const page = await send<{ content: { name: string; displayName: string }[] }>(
      this.request.get(`${API_URL}/resources?size=100&sort=id&search=${encodeURIComponent(text)}`, {
        headers: this.headers(),
      }),
    );
    return page.content.filter((r) => r.displayName.includes(text)).map((r) => r.name);
  }

  createEntry(person: Person, bodyText: string, input: EntryInput): Promise<{ id: number }> {
    return this.createPost(person, bodyText, serializeEntry(input));
  }

  /** A post with any data at all, for data the app's own schema would refuse to write. */
  createPost(person: Person, bodyText: string, data: unknown): Promise<{ id: number }> {
    return send(
      this.request.post(`${API_URL}/resources/${person.id}/posts`, {
        headers: this.headers(),
        data: { userId: this.user.id, bodyText, data },
      }),
    );
  }

  /** An edit, as the app sends it: the whole data. The API keeps the version it replaces. */
  editEntry(postId: number, bodyText: string, input: EntryInput): Promise<{ revision: number }> {
    return send(
      this.request.patch(`${API_URL}/posts/${postId}`, {
        headers: this.headers(),
        data: { userId: this.user.id, bodyText, data: serializeEntry(input) },
      }),
    );
  }

  /** A response to an entry: a reply with response data. */
  createResponse(entryId: number, bodyText: string, input: ResponseInput): Promise<{ id: number }> {
    return send(
      this.request.post(`${API_URL}/posts/${entryId}/replies`, {
        headers: this.headers(),
        data: { userId: this.user.id, bodyText, data: serializeResponse(input) },
      }),
    );
  }

  /** An edit of a response, with its whole data. */
  editResponse(
    postId: number,
    bodyText: string,
    input: ResponseInput,
  ): Promise<{ revision: number }> {
    return send(
      this.request.patch(`${API_URL}/posts/${postId}`, {
        headers: this.headers(),
        data: { userId: this.user.id, bodyText, data: serializeResponse(input) },
      }),
    );
  }

  /** Attaches a file as the app does, multipart. */
  attach(
    postId: number,
    name: string,
    bytes: Buffer,
    mimeType = 'image/png',
  ): Promise<{ id: number }> {
    return send(this.upload(postId, name, bytes, mimeType));
  }

  /** The raw upload response, to check what the API refuses. */
  upload(postId: number, name: string, bytes: Buffer, mimeType: string): Promise<APIResponse> {
    return this.request.post(`${API_URL}/posts/${postId}/attachments`, {
      headers: this.headers(),
      multipart: { file: { name, mimeType, buffer: bytes } },
    });
  }

  attachmentContent(attachmentId: number): Promise<APIResponse> {
    return this.request.get(`${API_URL}/attachments/${attachmentId}/content`, {
      headers: this.headers(),
    });
  }

  async attachmentIds(postId: number): Promise<number[]> {
    const attachments = await send<{ id: number }[]>(
      this.request.get(`${API_URL}/posts/${postId}/attachments`, { headers: this.headers() }),
    );
    return attachments.map((a) => a.id);
  }

  async revisionCount(postId: number): Promise<number> {
    const revisions = await send<unknown[]>(
      this.request.get(`${API_URL}/posts/${postId}/revisions`, { headers: this.headers() }),
    );
    return revisions.length;
  }

  async postCount(): Promise<number> {
    const page = await send<{ totalElements: number }>(
      this.request.get(`${API_URL}/users/${this.user.id}/posts?size=1`, {
        headers: this.headers(),
      }),
    );
    return page.totalElements;
  }

  private headers(): Record<string, string> {
    return { ...domainHeaders(), 'X-User-Id': String(this.user.id) };
  }
}

function domainHeaders(): Record<string, string> {
  return { 'X-Domain': 'diary/cya' };
}

async function send<T>(pending: Promise<APIResponse>): Promise<T> {
  const response = await pending;
  expect(response.ok(), `${response.url()}: ${await response.text()}`).toBe(true);
  return (await response.json()) as T;
}
