import { describe, expect, it } from 'vitest';
import { DEFAULT_API_BASE_URL } from '../core/config';
import { fetchCall, jsonResponse, stubFetch } from '../test/fetch';
import { attachment, pageResponse, pngFile } from '../test/fixtures';
import {
  deleteAttachment,
  fetchAttachmentContent,
  listAllAttachmentsByUser,
  uploadAttachment,
} from './attachments';

describe('attachments API', () => {
  it('uploads a screenshot as a multipart body with its file name', async () => {
    const fetchMock = stubFetch(jsonResponse(attachment(), 201));
    const file = pngFile('Screenshot 9.41 PM.png');

    await uploadAttachment(5, file);

    const { url, init } = fetchCall(fetchMock);
    expect(url).toBe(`${DEFAULT_API_BASE_URL}/posts/5/attachments`);
    expect(init.method).toBe('POST');
    const sent = (init.body as FormData).get('file') as File;
    expect(sent.name).toBe('Screenshot 9.41 PM.png');
    expect(new Uint8Array(await sent.arrayBuffer())).toEqual(
      new Uint8Array(await file.arrayBuffer()),
    );
  });

  it("loads every page of the user's screenshots", async () => {
    const fetchMock = stubFetch(
      pageResponse([attachment({ id: 1 })], 0, 2),
      pageResponse([attachment({ id: 2 })], 1, 2),
    );

    const all = await listAllAttachmentsByUser(7);

    expect(all.map((a) => a.id)).toEqual([1, 2]);
    expect(fetchCall(fetchMock, 1).url).toBe(
      `${DEFAULT_API_BASE_URL}/users/7/attachments?page=1&size=100&sort=id`,
    );
  });

  it('fetches the bytes of one screenshot', async () => {
    const fetchMock = stubFetch(new Response(new Uint8Array([0x89, 0x50])));

    const blob = await fetchAttachmentContent(3);

    expect(blob.size).toBe(2);
    expect(fetchCall(fetchMock).url).toBe(`${DEFAULT_API_BASE_URL}/attachments/3/content`);
  });

  it('deletes one', async () => {
    const fetchMock = stubFetch(new Response(null, { status: 204 }));

    await deleteAttachment(3);

    const { url, init } = fetchCall(fetchMock);
    expect(url).toBe(`${DEFAULT_API_BASE_URL}/attachments/3`);
    expect(init.method).toBe('DELETE');
  });
});
