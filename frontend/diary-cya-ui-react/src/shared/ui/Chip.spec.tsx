import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Chip } from './Chip';

describe('Chip', () => {
  it('has no remove button unless it can be removed', () => {
    render(<Chip>Insult</Chip>);

    expect(screen.getByText('Insult')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('removes itself through a labelled button', async () => {
    const onRemove = vi.fn();
    render(
      <Chip removeLabel="Remove Alex" onRemove={onRemove}>
        Alex
      </Chip>,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Remove Alex' }));

    expect(onRemove).toHaveBeenCalledOnce();
  });

  it('takes a tag group’s palette and a tooltip', () => {
    render(
      <Chip palette="negative" title="Negative group">
        anger
      </Chip>,
    );

    const chip = screen.getByText('anger');
    expect(chip).toHaveAttribute('data-palette', 'negative');
    expect(chip).toHaveAttribute('title', 'Negative group');
  });
});
