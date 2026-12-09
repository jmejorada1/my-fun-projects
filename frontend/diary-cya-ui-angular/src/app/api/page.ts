import { EMPTY, Observable, expand, reduce } from 'rxjs';

/** Shape of a Spring Data `Page<T>` JSON response (the fields used here). */
export interface Page<T> {
  content: T[];
  number: number;
  totalPages: number;
}

/** The posts API caps page size at 100. */
export const MAX_PAGE_SIZE = 100;

/** Requests page 0, then each next page until the last, and concatenates their content. */
export function fetchAllPages<T>(getPage: (page: number) => Observable<Page<T>>): Observable<T[]> {
  return getPage(0).pipe(
    expand((page) => (page.number + 1 < page.totalPages ? getPage(page.number + 1) : EMPTY)),
    reduce((all, page) => all.concat(page.content), [] as T[]),
  );
}
