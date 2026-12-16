/** The posts API caps `resource.name` at 32 characters. */
export const MAX_SLUG_LENGTH = 32;

/**
 * A person's `resource.name`: lowercase letters, digits and hyphens. Falls
 * back to "person" for a name with none of those (e.g. only emoji).
 */
export function slugify(displayName: string): string {
  const slug = displayName
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, MAX_SLUG_LENGTH)
    .replace(/-+$/, '');
  return slug || 'person';
}

/** The nth try at a free name: the slug itself, then slug-2, slug-3, ... within the cap. */
export function withSuffix(slug: string, attempt: number): string {
  if (attempt <= 1) {
    return slug;
  }
  const suffix = `-${attempt}`;
  return `${slug.slice(0, MAX_SLUG_LENGTH - suffix.length).replace(/-+$/, '')}${suffix}`;
}
