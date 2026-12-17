import { describe, expect, it, vi } from 'vitest';
import { type Page, fetchAllPages, pageQuery } from './page';

function page<T>(content: T[], number: number, totalPages: number): Promise<Page<T>> {
  return Promise.resolve({ content, number, totalPages });
}

describe('fetchAllPages', () => {
  it('requests every page in order and concatenates their content', async () => {
    const getPage = vi.fn((n: number) => page([`p${n}a`, `p${n}b`], n, 3));

    const all = await fetchAllPages(getPage);

    expect(all).toEqual(['p0a', 'p0b', 'p1a', 'p1b', 'p2a', 'p2b']);
    expect(getPage.mock.calls.map(([n]) => n)).toEqual([0, 1, 2]);
  });

  it('makes one request for a single page', async () => {
    const getPage = vi.fn(() => page([1], 0, 1));

    expect(await fetchAllPages(getPage)).toEqual([1]);
    expect(getPage).toHaveBeenCalledTimes(1);
  });

  it('returns an empty list when there is nothing (totalPages 0)', async () => {
    const getPage = vi.fn(() => page<number>([], 0, 0));

    expect(await fetchAllPages(getPage)).toEqual([]);
    expect(getPage).toHaveBeenCalledTimes(1);
  });

  it('fails when a later page fails', async () => {
    const getPage = vi.fn((n: number) =>
      n === 0 ? page([1], 0, 2) : Promise.reject(new Error('down')),
    );

    await expect(fetchAllPages(getPage)).rejects.toThrow('down');
  });
});

describe('pageQuery', () => {
  it('asks for 100 items sorted by ID', () => {
    expect(pageQuery(2)).toBe('page=2&size=100&sort=id');
  });
});
