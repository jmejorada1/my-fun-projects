/** What the screenshot picker accepts (spec §4.5): the API's rules, checked when a file is picked. */
import {
  MAX_SCREENSHOTS,
  MAX_SCREENSHOT_BYTES,
  SIGNATURE_LENGTH,
  imageTypeOf,
} from '../diary/screenshots';

export interface PickResult {
  accepted: File[];
  /** One message per refused file, naming it. */
  refused: string[];
}

/**
 * Splits `files` into those that can be attached and those that can't.
 * `room` is how many more fit on the post. The type comes from the bytes,
 * as the API decides it, not from the name.
 */
export async function pickScreenshots(files: readonly File[], room: number): Promise<PickResult> {
  const accepted: File[] = [];
  const refused: string[] = [];
  for (const file of files) {
    const problem = await problemWith(file);
    if (problem) {
      refused.push(problem);
    } else if (accepted.length >= room) {
      refused.push(
        `${file.name} wasn’t added: ${MAX_SCREENSHOTS} screenshots is the most one post can have.`,
      );
    } else {
      accepted.push(file);
    }
  }
  return { accepted, refused };
}

async function problemWith(file: File): Promise<string | null> {
  if (file.size === 0) {
    return `${file.name} is empty.`;
  }
  if (file.size > MAX_SCREENSHOT_BYTES) {
    return `${file.name} is over 10 MB.`;
  }
  const head = new Uint8Array(await file.slice(0, SIGNATURE_LENGTH).arrayBuffer());
  return imageTypeOf(head) ? null : `${file.name} isn’t a PNG, JPEG or WebP image.`;
}
