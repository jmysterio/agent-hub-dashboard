import type { ReactNode } from 'react';
import { isTauri } from '../app/platform';

const GITHUB = /^https:\/\/github\.com\//;

/** Opens a github.com page in the default browser. NEON//OPS only ever reads GitHub; links are the one way out. */
export async function openExternal(url: string): Promise<void> {
  if (!GITHUB.test(url)) return;
  if (isTauri()) {
    const { openUrl } = await import('@tauri-apps/plugin-opener');
    await openUrl(url);
  } else {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
}

export function ExtLink({ href, children, className, label }: { href: string | null | undefined; children: ReactNode; className?: string; label?: string }) {
  if (!href || !GITHUB.test(href)) return <span className={className}>{children}</span>;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={className}
      aria-label={label}
      onClick={(e) => {
        if (isTauri()) {
          e.preventDefault();
          void openExternal(href);
        }
      }}
    >
      {children}
    </a>
  );
}
