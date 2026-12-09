import { firstValueFrom, of } from 'rxjs';
import { Page, fetchAllPages } from './page';

function page<T>(content: T[], number: number, totalPages: number): Page<T> {
  return { content, number, totalPages };
}

describe('fetchAllPages', () => {
  it('requests every page in order and concatenates their content', async () => {
    const getPage = vi.fn((n: number) => of(page([`p${n}a`, `p${n}b`], n, 3)));

    const all = await firstValueFrom(fetchAllPages(getPage));

    expect(all).toEqual(['p0a', 'p0b', 'p1a', 'p1b', 'p2a', 'p2b']);
    expect(getPage.mock.calls.map(([n]) => n)).toEqual([0, 1, 2]);
  });

  it('makes one request for a single page', async () => {
    const getPage = vi.fn(() => of(page([1], 0, 1)));

    expect(await firstValueFrom(fetchAllPages(getPage))).toEqual([1]);
    expect(getPage).toHaveBeenCalledTimes(1);
  });

  it('returns an empty list when there is nothing (totalPages 0)', async () => {
    const getPage = vi.fn(() => of(page<number>([], 0, 0)));

    expect(await firstValueFrom(fetchAllPages(getPage))).toEqual([]);
    expect(getPage).toHaveBeenCalledTimes(1);
  });
});
