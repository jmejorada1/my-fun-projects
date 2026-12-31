import { describe, expect, it } from 'vitest';
import { attachment, diaryResponse } from '../test/fixtures';
import {
  MAX_SCREENSHOT_BYTES,
  attachmentsByPost,
  evidenceCount,
  formatSize,
  imageTypeOf,
} from './screenshots';

const bytes = (...values: (number | string)[]) =>
  new Uint8Array(
    values.flatMap((v) => (typeof v === 'string' ? [...v].map((c) => c.charCodeAt(0)) : [v])),
  );

describe('imageTypeOf', () => {
  it('names PNG, JPEG and WebP from their first bytes', () => {
    expect(imageTypeOf(bytes(0x89, 'PNG', 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13))).toBe('image/png');
    expect(imageTypeOf(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe('image/jpeg');
    expect(imageTypeOf(bytes('RIFF', 36, 0, 0, 0, 'WEBPVP8 '))).toBe('image/webp');
  });

  it('refuses SVG, GIF, text, another RIFF file and a cut-off signature', () => {
    expect(imageTypeOf(bytes('<svg xmlns="'))).toBeNull();
    expect(imageTypeOf(bytes('GIF89a', 1, 0, 1, 0))).toBeNull();
    expect(imageTypeOf(bytes('just text'))).toBeNull();
    expect(imageTypeOf(bytes('RIFF', 36, 0, 0, 0, 'WAVEfmt '))).toBeNull();
    expect(imageTypeOf(bytes(0x89, 'PNG', 0x0d, 0x0a, 0x1a))).toBeNull();
    expect(imageTypeOf(new Uint8Array())).toBeNull();
  });
});

describe('attachmentsByPost', () => {
  it('groups by post, oldest first, with ties in id order', () => {
    const later = attachment({ id: 3, postId: 1, createdAt: '2026-11-21T10:00:00Z' });
    const first = attachment({ id: 2, postId: 1, createdAt: '2026-11-20T10:00:00Z' });
    const tied = attachment({ id: 1, postId: 1, createdAt: '2026-11-20T10:00:00Z' });
    const other = attachment({ id: 4, postId: 2 });

    const byPost = attachmentsByPost([later, first, other, tied]);

    expect(byPost.get(1)?.map((a) => a.id)).toEqual([1, 2, 3]);
    expect(byPost.get(2)?.map((a) => a.id)).toEqual([4]);
    expect(byPost.get(9)).toBeUndefined();
  });
});

describe('evidenceCount', () => {
  it("counts the entry's screenshots and its responses' together", () => {
    const responses = [diaryResponse({ id: 61 }), diaryResponse({ id: 62 })];
    const byPost = attachmentsByPost([
      attachment({ id: 1, postId: 5 }),
      attachment({ id: 2, postId: 61 }),
      attachment({ id: 3, postId: 61 }),
      attachment({ id: 4, postId: 99 }),
    ]);

    expect(evidenceCount(5, responses, byPost)).toBe(3);
    expect(evidenceCount(6, [], byPost)).toBe(0);
  });
});

describe('formatSize', () => {
  it('shows kilobytes under a megabyte, and megabytes to one decimal', () => {
    expect(formatSize(12)).toBe('1 KB');
    expect(formatSize(482_113)).toBe('471 KB');
    expect(formatSize(2_516_582)).toBe('2.4 MB');
    expect(formatSize(MAX_SCREENSHOT_BYTES)).toBe('10.0 MB');
  });
});
