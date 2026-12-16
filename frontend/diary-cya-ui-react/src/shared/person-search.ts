import type { Person } from '../diary/timeline';

const MAX_MATCHES = 8;

/** People whose name contains the query, ignoring case, minus anyone already chosen. */
export function matchPeople(people: Person[], query: string, exclude: readonly number[]): Person[] {
  const term = query.trim().toLowerCase();
  if (!term) {
    return [];
  }
  const excluded = new Set(exclude);
  return people
    .filter((p) => !excluded.has(p.id) && p.displayName.toLowerCase().includes(term))
    .slice(0, MAX_MATCHES);
}

/** True when nobody has exactly this name yet, so the picker can offer to add them. */
export function isNewName(people: Person[], query: string): boolean {
  const term = query.trim().toLowerCase();
  return term !== '' && !people.some((p) => p.displayName.toLowerCase() === term);
}
