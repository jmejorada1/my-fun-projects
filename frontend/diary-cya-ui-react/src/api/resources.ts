import { AppHttpError, apiRequest } from '../core/http';
import { slugify, withSuffix } from '../diary/slug';
import type { Context, Person } from '../diary/timeline';
import { type Page, fetchAllPages, pageQuery } from './page';

interface ResourceResponse {
  id: number;
  displayName: string;
  category: Context;
}

/** Enough tries for "alex", "alex-2" ... "alex-20"; past that, something else is wrong. */
const MAX_NAME_ATTEMPTS = 20;

/** People are the diary domain's resources; contexts are its resource categories. */
export async function listAllPeople(): Promise<Person[]> {
  const resources = await fetchAllPages((page) =>
    apiRequest<Page<ResourceResponse>>(`/resources?${pageQuery(page)}`),
  );
  return resources.map(toPerson);
}

export function listContexts(): Promise<Context[]> {
  return apiRequest('/resource-categories');
}

/** `name` must be unique in the domain, so a 409 retries with -2, -3 and so on. */
export async function createPerson(displayName: string, contextId: number): Promise<Person> {
  const slug = slugify(displayName);
  for (let attempt = 1; ; attempt++) {
    try {
      const resource = await apiRequest<ResourceResponse>('/resources', {
        method: 'POST',
        body: { name: withSuffix(slug, attempt), displayName, categoryId: contextId },
      });
      return toPerson(resource);
    } catch (err) {
      if (!isConflict(err) || attempt >= MAX_NAME_ATTEMPTS) {
        throw err;
      }
    }
  }
}

function isConflict(err: unknown): boolean {
  return err instanceof AppHttpError && err.status === 409;
}

function toPerson(resource: ResourceResponse): Person {
  return { id: resource.id, displayName: resource.displayName, context: resource.category };
}
