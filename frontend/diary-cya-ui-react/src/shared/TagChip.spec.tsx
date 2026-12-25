import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { TagChip } from './TagChip';

describe('TagChip', () => {
  it('shows a sign and names its group, for positive and negative', () => {
    render(
      <ul>
        <li>
          <TagChip tag="love" group="positive" />
        </li>
        <li>
          <TagChip tag="anger" group="negative" />
        </li>
      </ul>,
    );

    const [love, anger] = screen.getAllByRole('listitem');
    expect(love).toHaveTextContent('+love, Positive group');
    expect(anger).toHaveTextContent('−anger, Negative group');
    expect(screen.getByTitle('Negative group')).toHaveAttribute('data-palette', 'negative');
  });

  it('shows an added group by name, in its own color, with no sign', () => {
    render(<TagChip tag="stayed-calm" group="self-control" />);

    const chip = screen.getByTitle('self-control group');
    expect(chip).toHaveTextContent(/^stayed-calm, self-control group$/);
    expect(chip.getAttribute('data-palette')).toMatch(/^[1-6]$/);
  });

  it('shows markup in a tag as text', () => {
    render(<TagChip tag="<img src=x onerror=alert(1)>" group="<b>bold</b>" />);

    expect(screen.getByTitle('<b>bold</b> group')).toHaveTextContent(
      '<img src=x onerror=alert(1)>',
    );
    expect(document.querySelector('img')).toBeNull();
  });
});
