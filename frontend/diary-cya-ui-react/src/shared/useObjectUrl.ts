import { useEffect, useState } from 'react';

/**
 * A blob URL for `blob`, revoked when the blob changes or the component
 * unmounts, so the bytes don't outlive the screen (react-security.md).
 */
export function useObjectUrl(blob: Blob | null): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!blob) {
      setUrl(null);
      return;
    }
    const created = URL.createObjectURL(blob);
    setUrl(created);
    return () => URL.revokeObjectURL(created);
  }, [blob]);
  return url;
}
