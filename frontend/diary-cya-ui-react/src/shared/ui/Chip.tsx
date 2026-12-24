import type { ReactNode } from 'react';
import styles from './Chip.module.css';

/** A tag group's color: a built-in group's own, or one of six for an added group. */
export type ChipPalette = 'positive' | 'negative' | 'neutral' | '1' | '2' | '3' | '4' | '5' | '6';

type ChipProps = {
  children: ReactNode;
  tone?: 'neutral' | 'accent';
  /** Colors the chip as a tag group. Overrides `tone`. */
  palette?: ChipPalette;
  /** A tooltip, e.g. a tag's group. */
  title?: string;
} & ({ onRemove?: undefined } | { onRemove: () => void; removeLabel: string });

export function Chip({ children, tone = 'neutral', palette, title, ...remove }: ChipProps) {
  return (
    <span
      className={`${styles.chip} ${palette ? styles.palette : styles[tone]}`}
      data-palette={palette}
      title={title}
    >
      {children}
      {remove.onRemove && (
        <button
          type="button"
          className={styles.remove}
          aria-label={remove.removeLabel}
          onClick={remove.onRemove}
        >
          ×
        </button>
      )}
    </span>
  );
}
