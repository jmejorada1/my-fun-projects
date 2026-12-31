import { describe, expect, it } from 'vitest';
import { fetchCall, jsonResponse, stubFetch } from '../test/fetch';
import { attachment, pngFile } from '../test/fixtures';
import { uploadScreenshots } from './screenshot-upload';

describe('uploadScreenshots', () => {
  it('uploads each in order and returns null once all are attached', async () => {
    const fetchMock = stubFetch(jsonResponse(attachment(), 201), jsonResponse(attachment(), 201));

    const left = await uploadScreenshots(5, [pngFile('a.png'), pngFile('b.png')]);

    expect(left).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(((fetchCall(fetchMock, 1).init.body as FormData).get('file') as File).name).toBe(
      'b.png',
    );
  });

  it('stops at the first failure and keeps it and the rest to retry', async () => {
    const fetchMock = stubFetch(
      jsonResponse(attachment(), 201),
      jsonResponse({ detail: 'Only PNG, JPEG and WebP images can be attached' }, 415),
    );
    const files = [pngFile('a.png'), pngFile('b.png'), pngFile('c.png')];

    const left = await uploadScreenshots(5, files);

    expect(left).toEqual({
      postId: 5,
      files: [files[1], files[2]],
      error: 'Only PNG, JPEG and WebP images can be attached',
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('does nothing for no files', async () => {
    const fetchMock = stubFetch();

    expect(await uploadScreenshots(5, [])).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
