import { describe, expect, it } from 'vitest';
import { ALEX, MOM, SAM } from '../test/fixtures';
import { isNewName, matchPeople } from './person-search';

const people = [ALEX, SAM, MOM];

describe('matchPeople', () => {
  it('matches part of a name, ignoring case and surrounding spaces', () => {
    expect(matchPeople(people, '  CHEN ', [])).toEqual([ALEX]);
    expect(matchPeople(people, 'o', [])).toEqual([SAM, MOM]);
  });

  it('matches nothing for a blank query', () => {
    expect(matchPeople(people, '   ', [])).toEqual([]);
  });

  it('leaves out people already chosen', () => {
    expect(matchPeople(people, 'o', [SAM.id])).toEqual([MOM]);
  });

  it('shows at most eight matches', () => {
    const many = Array.from({ length: 10 }, (_, i) => ({ ...ALEX, id: i, displayName: `Al ${i}` }));

    expect(matchPeople(many, 'al', [])).toHaveLength(8);
  });
});

describe('isNewName', () => {
  it('is true for a name nobody has, and false for an exact match in any case', () => {
    expect(isNewName(people, 'Alex')).toBe(true);
    expect(isNewName(people, ' alex chen ')).toBe(false);
    expect(isNewName(people, '  ')).toBe(false);
  });
});
