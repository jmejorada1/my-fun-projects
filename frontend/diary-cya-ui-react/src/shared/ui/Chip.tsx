import type { ReactNode } from 'react';
import styles from './Chip.module.css';

type ChipProps = {
  children: ReactNode;
  tone?: 'neutral' | 'accent';
} & ({ onRemove?: undefined } | { onRemove: () => void; removeLabel: string });

export function Chip({ children, tone = 'neutral', ...remove }: ChipProps) {
  return (
    <span className={`${styles.chip} ${styles[tone]}`}>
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
