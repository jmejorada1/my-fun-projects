import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, map, throwError } from 'rxjs';
import { ApiConfigService } from '../core/api-config';
import { slugify, withSuffix } from '../diary/slug';
import { Context, Person } from '../diary/timeline';
import { MAX_PAGE_SIZE, Page, fetchAllPages } from './page';

interface ResourceResponse {
  id: number;
  displayName: string;
  category: Context;
}

/** Enough tries for "alex", "alex-2" ... "alex-20"; past that, something else is wrong. */
const MAX_NAME_ATTEMPTS = 20;

/** People are the diary domain's resources; contexts are its resource categories. */
@Injectable({ providedIn: 'root' })
export class ResourceService {
  private readonly http = inject(HttpClient);
  private readonly apiConfig = inject(ApiConfigService);

  listAll(): Observable<Person[]> {
    const url = `${this.apiConfig.baseUrl()}/resources`;
    return fetchAllPages((page) =>
      this.http.get<Page<ResourceResponse>>(url, {
        params: { page, size: MAX_PAGE_SIZE, sort: 'id' },
      }),
    ).pipe(map((resources) => resources.map(toPerson)));
  }

  listContexts(): Observable<Context[]> {
    return this.http.get<Context[]>(`${this.apiConfig.baseUrl()}/resource-categories`);
  }

  /** `name` must be unique in the domain, so a 409 retries with -2, -3 and so on. */
  create(displayName: string, contextId: number): Observable<Person> {
    const url = `${this.apiConfig.baseUrl()}/resources`;
    const slug = slugify(displayName);
    const attempt = (n: number): Observable<ResourceResponse> =>
      this.http
        .post<ResourceResponse>(url, { name: withSuffix(slug, n), displayName, categoryId: contextId })
        .pipe(
          catchError((err: { status?: number }) =>
            err.status === 409 && n < MAX_NAME_ATTEMPTS ? attempt(n + 1) : throwError(() => err),
          ),
        );
    return attempt(1).pipe(map(toPerson));
  }
}

function toPerson(resource: ResourceResponse): Person {
  return { id: resource.id, displayName: resource.displayName, context: resource.category };
}
