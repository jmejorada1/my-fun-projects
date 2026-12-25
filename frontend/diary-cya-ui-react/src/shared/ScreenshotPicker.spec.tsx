import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { pngFile } from '../test/fixtures';
import { ScreenshotPicker } from './ScreenshotPicker';

let picked: readonly File[] = [];

function Harness({ attachedCount = 0 }: { attachedCount?: number }) {
  const [files, setFiles] = useState<readonly File[]>([]);
  picked = files;
  return (
    <form>
      <textarea aria-label="Notes" />
      <ScreenshotPicker value={files} onChange={setFiles} attachedCount={attachedCount} />
    </form>
  );
}

function renderPicker(attachedCount?: number) {
  picked = [];
  render(<Harness attachedCount={attachedCount} />);
  // The input's accept list would hide refused files from the test; the picker checks bytes anyway.
  return userEvent.setup({ applyAccept: false });
}

const chooser = () => screen.getByLabelText('Choose screenshots');
const textFile = (name: string) => new File(['just some text'], name, { type: 'image/png' });

describe('ScreenshotPicker', () => {
  it('adds chosen screenshots to the list to attach', async () => {
    const user = renderPicker();

    await user.upload(chooser(), [pngFile('one.png'), pngFile('two.png')]);

    const list = await screen.findByRole('list', { name: 'Screenshots to attach' });
    expect(list).toHaveTextContent('one.png');
    expect(list).toHaveTextContent('two.png');
    expect(picked.map((f) => f.name)).toEqual(['one.png', 'two.png']);
    expect(screen.getByText('8 more can be attached.')).toBeInTheDocument();
  });

  it('adds a pasted screenshot from anywhere on the page', async () => {
    renderPicker();
    const pasted = pngFile('image.png');

    fireEvent.paste(screen.getByLabelText('Notes'), { clipboardData: { files: [pasted] } });

    await waitFor(() => expect(picked).toEqual([pasted]));
    expect(screen.getByRole('list', { name: 'Screenshots to attach' })).toHaveTextContent(
      'image.png',
    );
  });

  it('leaves a paste with no files to the field', async () => {
    renderPicker();

    const notPrevented = fireEvent.paste(screen.getByLabelText('Notes'), {
      clipboardData: { files: [] },
    });

    expect(notPrevented).toBe(true);
    expect(picked).toEqual([]);
  });

  it('adds a dropped screenshot', async () => {
    renderPicker();
    const dropped = pngFile('dropped.png');

    fireEvent.drop(chooser().closest('div')!.parentElement!, {
      dataTransfer: { files: [dropped] },
    });

    await waitFor(() => expect(picked).toEqual([dropped]));
  });

  it('refuses an SVG, a text file named .png, an empty file and one over 10 MB, saying why', async () => {
    const user = renderPicker();
    const svg = new File(['<svg xmlns="http://www.w3.org/2000/svg"/>'], 'logo.svg', {
      type: 'image/svg+xml',
    });
    const big = pngFile('huge.png', 10 * 1024 * 1024 + 1);

    await user.upload(chooser(), [svg, textFile('notes.png'), new File([], 'empty.png'), big]);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('logo.svg isn’t a PNG, JPEG or WebP image.');
    expect(alert).toHaveTextContent('notes.png isn’t a PNG, JPEG or WebP image.');
    expect(alert).toHaveTextContent('empty.png is empty.');
    expect(alert).toHaveTextContent('huge.png is over 10 MB.');
    expect(picked).toEqual([]);
  });

  it('keeps the good files from a mixed pick', async () => {
    const user = renderPicker();

    await user.upload(chooser(), [textFile('notes.png'), pngFile('good.png')]);

    expect(await screen.findByRole('alert')).toHaveTextContent('notes.png');
    expect(picked.map((f) => f.name)).toEqual(['good.png']);
  });

  it('refuses the 11th, counting those already attached', async () => {
    const user = renderPicker(8);

    await user.upload(chooser(), [pngFile('a.png'), pngFile('b.png'), pngFile('c.png')]);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'c.png wasn’t added: 10 screenshots is the most one post can have.',
    );
    expect(picked.map((f) => f.name)).toEqual(['a.png', 'b.png']);
    expect(screen.getByText('No more can be attached.')).toBeInTheDocument();
    expect(chooser()).toBeDisabled();
    expect(screen.getByText(/8 already attached\./)).toBeInTheDocument();
  });

  it('removes a picked screenshot', async () => {
    const user = renderPicker();
    await user.upload(chooser(), [pngFile('keep.png'), pngFile('drop.png')]);

    await user.click(await screen.findByRole('button', { name: 'Remove drop.png' }));

    expect(picked.map((f) => f.name)).toEqual(['keep.png']);
  });

  it('shows a file name containing markup as text', async () => {
    const user = renderPicker();
    const markup = '<img src=x onerror=alert(1)>.png';

    await user.upload(chooser(), [pngFile(markup)]);

    expect(await screen.findByText(markup)).toBeInTheDocument();
    expect(document.querySelector('img[src="x"]')).toBeNull();
  });
});
