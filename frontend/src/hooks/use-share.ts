import { useState } from 'react';

/** The native share sheet where there is one, else the page link on the clipboard; `copied` shows for 2 s. */
export function useShare() {
  const [copied, setCopied] = useState(false);

  const share = async (title: string) => {
    const url = window.location.href;
    if (navigator.share) {
      try {
        await navigator.share({ title, url });
        return;
      } catch {
        // User cancelled or share unsupported; fall back to clipboard.
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked in restricted contexts.
    }
  };

  return { share, copied };
}
