/** Shape of a Spring Data `Page<T>` JSON response (the fields used here). */
export interface Page<T> {
  content: T[];
  number: number;
  totalPages: number;
}

/** The posts API caps page size at 100. */
export const MAX_PAGE_SIZE = 100;

/** The query for one page, sorted by ID so pages don't shift while loading. */
export function pageQuery(page: number): string {
  return new URLSearchParams({
    page: String(page),
    size: String(MAX_PAGE_SIZE),
    sort: 'id',
  }).toString();
}

/** Requests page 0, then each next page until the last, and concatenates their content. */
export async function fetchAllPages<T>(getPage: (page: number) => Promise<Page<T>>): Promise<T[]> {
  const all: T[] = [];
  let page = await getPage(0);
  all.push(...page.content);
  while (page.number + 1 < page.totalPages) {
    page = await getPage(page.number + 1);
    all.push(...page.content);
  }
  return all;
}
