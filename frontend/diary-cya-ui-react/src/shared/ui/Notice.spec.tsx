import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Notice } from './Notice';

describe('Notice', () => {
  it('announces an error at once', () => {
    render(<Notice tone="error">Could not save the entry.</Notice>);

    expect(screen.getByRole('alert')).toHaveTextContent('Could not save the entry.');
  });

  it('announces info politely by default', () => {
    render(<Notice>2 entries couldn’t be read.</Notice>);

    expect(screen.getByRole('status')).toHaveTextContent('2 entries couldn’t be read.');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
