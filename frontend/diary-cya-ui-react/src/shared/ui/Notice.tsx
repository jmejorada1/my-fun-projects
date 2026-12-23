import type { ReactNode } from 'react';
import styles from './Notice.module.css';

interface NoticeProps {
  tone?: 'info' | 'error';
  children: ReactNode;
}

/** A message about the whole screen or form. Errors are announced at once, info politely. */
export function Notice({ tone = 'info', children }: NoticeProps) {
  return (
    <p role={tone === 'error' ? 'alert' : 'status'} className={`${styles.notice} ${styles[tone]}`}>
      {children}
    </p>
  );
}
