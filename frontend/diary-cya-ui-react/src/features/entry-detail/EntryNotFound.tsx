import { Link } from 'react-router';
import { Notice } from '../../shared/ui/Notice';
import text from '../../shared/ui/Text.module.css';

/** For an entry ID that isn't in the loaded diary: deleted, mistyped, or someone else's. */
export function EntryNotFound({ loadError }: { loadError: string | null }) {
  if (loadError) {
    return <Notice tone="error">{loadError}</Notice>;
  }
  return (
    <>
      <h1>Entry not found</h1>
      <p className={text.muted}>
        It may have been deleted. <Link to="/">Back to the timeline</Link>
      </p>
    </>
  );
}
