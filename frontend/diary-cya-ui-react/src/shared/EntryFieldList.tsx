import type { DisplayField } from '../diary/entry-fields';
import styles from './EntryFieldList.module.css';

/** An entry's or response's fields as a description list: each label, then each of its values. */
export function EntryFieldList({ fields }: { fields: DisplayField[] }) {
  return (
    <dl className={styles.list}>
      {fields.map((field) => (
        <div key={field.key} className={styles.row}>
          <dt>{field.label}</dt>
          {field.values.map((value, i) => (
            <dd key={i}>{value}</dd>
          ))}
        </div>
      ))}
    </dl>
  );
}
