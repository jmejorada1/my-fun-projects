import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchCall, jsonResponse, stubFetch } from '../test/fetch';
import { attachment } from '../test/fixtures';
import { ScreenshotList } from './ScreenshotList';

function stubObjectUrls() {
  let n = 0;
  const create = vi.spyOn(URL, 'createObjectURL').mockImplementation(() => `blob:test/${++n}`);
  const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  return { create, revoke };
}

afterEach(() => vi.restoreAllMocks());

const png = () => new Response(new Uint8Array([0x89, 0x50, 0x4e, 0x47]));

describe('ScreenshotList', () => {
  it('shows each screenshot through a blob URL, with its hash, upload time and size', async () => {
    const urls = stubObjectUrls();
    const fetchMock = stubFetch(png());
    const shot = attachment({ id: 3, sha256: 'ab'.repeat(32) });

    render(
      <ScreenshotList attachments={[shot]} label="Screenshots of the entry" onRemove={vi.fn()} />,
    );

    const image = await screen.findByRole('img', { name: `Screenshot: ${shot.originalFilename}` });
    expect(image).toHaveAttribute('src', 'blob:test/1');
    expect(fetchCall(fetchMock).url).toMatch(/\/attachments\/3\/content$/);
    expect(urls.create.mock.calls[0]![0]).toBeInstanceOf(Blob);
    const list = screen.getByRole('list', { name: 'Screenshots of the entry' });
    expect(within(list).getByText('ab'.repeat(32))).toBeInTheDocument();
    expect(list).toHaveTextContent('SHA-256');
    expect(list).toHaveTextContent('Uploaded Nov 20, 2026');
    expect(list).toHaveTextContent('471 KB');
    expect(screen.getByRole('link', { name: 'Download' })).toHaveAttribute(
      'download',
      shot.originalFilename,
    );
  });

  it('revokes the blob URL when it unmounts', async () => {
    const urls = stubObjectUrls();
    stubFetch(png());
    const { unmount } = render(
      <ScreenshotList attachments={[attachment()]} label="Screenshots" onRemove={vi.fn()} />,
    );
    await screen.findByRole('img');
    expect(urls.revoke).not.toHaveBeenCalled();

    unmount();

    expect(urls.revoke).toHaveBeenCalledWith('blob:test/1');
  });

  it('says so when a screenshot fails to load', async () => {
    stubObjectUrls();
    stubFetch(jsonResponse({ detail: 'Attachment 900 not found' }, 404));

    render(<ScreenshotList attachments={[attachment()]} label="Screenshots" onRemove={vi.fn()} />);

    expect(await screen.findByRole('alert')).toHaveTextContent('Attachment 900 not found');
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it('removes one only after the warning', async () => {
    stubObjectUrls();
    stubFetch(png());
    const onRemove = vi.fn().mockResolvedValue(undefined);
    const shot = attachment();
    render(<ScreenshotList attachments={[shot]} label="Screenshots" onRemove={onRemove} />);
    const user = userEvent.setup();

    await user.click(
      screen.getByRole('button', { name: `Remove screenshot: ${shot.originalFilename}` }),
    );
    const dialog = screen.getByRole('alertdialog', { name: 'Remove this screenshot?' });
    expect(dialog).toHaveTextContent('stays in the database, with its hash');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(onRemove).not.toHaveBeenCalled();

    await user.click(
      screen.getByRole('button', { name: `Remove screenshot: ${shot.originalFilename}` }),
    );
    await user.click(screen.getByRole('button', { name: 'Remove screenshot' }));

    await waitFor(() => expect(onRemove).toHaveBeenCalledWith(shot));
  });

  it('shows why a removal failed', async () => {
    stubObjectUrls();
    stubFetch(png());
    const onRemove = vi.fn().mockRejectedValue(new Error('boom'));
    const shot = attachment();
    render(<ScreenshotList attachments={[shot]} label="Screenshots" onRemove={onRemove} />);
    const user = userEvent.setup();

    await user.click(
      screen.getByRole('button', { name: `Remove screenshot: ${shot.originalFilename}` }),
    );
    await user.click(screen.getByRole('button', { name: 'Remove screenshot' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not remove the screenshot.');
  });

  it('shows a file name containing markup as text', async () => {
    stubObjectUrls();
    stubFetch(png());
    const markup = '<img src=x onerror=alert(1)>';

    render(
      <ScreenshotList
        attachments={[attachment({ originalFilename: markup })]}
        label="Screenshots"
        onRemove={vi.fn()}
      />,
    );

    expect(await screen.findByText(markup)).toBeInTheDocument();
    expect(document.querySelector('img[src="x"]')).toBeNull();
  });

  it('renders nothing without screenshots', () => {
    const { container } = render(
      <ScreenshotList attachments={[]} label="Screenshots" onRemove={vi.fn()} />,
    );

    expect(container).toBeEmptyDOMElement();
  });
});
