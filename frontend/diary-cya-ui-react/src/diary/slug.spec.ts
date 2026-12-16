import { describe, expect, it } from 'vitest';
import { MAX_SLUG_LENGTH, slugify, withSuffix } from './slug';

describe('slugify', () => {
  it.each([
    ['Alex Chen', 'alex-chen'],
    ['  Platform team!! ', 'platform-team'],
    ['José Núñez', 'jose-nunez'],
    ['A.B.', 'a-b'],
    ['--Alex  —  Chen--', 'alex-chen'],
    ['🙂', 'person'],
    ['', 'person'],
  ])('turns %j into %j', (name, slug) => {
    expect(slugify(name)).toBe(slug);
  });

  it('drops the hyphen when the cut lands on one', () => {
    expect(slugify(`${'a'.repeat(31)} b`)).toBe('a'.repeat(31));
  });

  it('stays within the API limit without a trailing hyphen', () => {
    const slug = slugify('The quite long name of a whole department here');

    expect(slug.length).toBeLessThanOrEqual(MAX_SLUG_LENGTH);
    expect(slug.endsWith('-')).toBe(false);
  });
});

describe('withSuffix', () => {
  it('uses the slug itself first, then -2, -3', () => {
    expect(withSuffix('alex', 1)).toBe('alex');
    expect(withSuffix('alex-chen', 2)).toBe('alex-chen-2');
    expect(withSuffix('alex', 2)).toBe('alex-2');
    expect(withSuffix('alex', 3)).toBe('alex-3');
  });

  it('shortens a full-length slug to fit the suffix', () => {
    const slug = 'a'.repeat(MAX_SLUG_LENGTH);

    expect(withSuffix(slug, 12)).toBe(`${'a'.repeat(MAX_SLUG_LENGTH - 3)}-12`);
  });

  it('drops a hyphen left at the cut', () => {
    const slug = `${'a'.repeat(29)}-bc`;

    expect(withSuffix(slug, 2)).toBe(`${'a'.repeat(29)}-2`);
  });
});
