import { useId, type ReactNode } from 'react';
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

/** What kind of GitHub page an address is, in the words of the line under its link. */
export function destination(href: string): string {
  const path = new URL(href).pathname;
  if (/^\/settings\/personal-access-tokens/.test(path)) return 'the token form';
  if (/^\/[^/]+\/[^/]+\/pull\/\d+/.test(path)) return 'pull request';
  if (/^\/[^/]+\/[^/]+\/issues\/\d+/.test(path)) return 'issue';
  if (/^\/[^/]+\/[^/]+\/actions\/runs\/\d+/.test(path)) return 'workflow run';
  if (/^\/[^/]+\/[^/]+\/blob\/.+\.feature$/.test(path)) return "this story's file";
  if (/^\/[^/]+\/[^/]+\/?$/.test(path)) return 'repository';
  return 'a page';
}

interface ExtLinkProps {
  href: string | null | undefined;
  children: ReactNode;
  className?: string;
  /** Overrides what the line under the link calls the page, as in "Opens {opens} on GitHub". */
  opens?: string;
  /** Text on the same line as the link, so the label line stays under both. */
  before?: ReactNode;
  after?: ReactNode;
}

/** A link to GitHub with a small line under it that says what it opens. Every link in the app goes through here, so none can miss its line. */
export function ExtLink({ href, children, className, opens, before, after }: ExtLinkProps) {
  const line = useId();
  if (!href || !GITHUB.test(href)) return <>{before}<span className={className}>{children}</span>{after}</>;
  return (
    <span className="ext">
      <span className="ext-line">
        {before}
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className={className}
          aria-describedby={line}
          onClick={(e) => {
            if (isTauri()) {
              e.preventDefault();
              void openExternal(href);
            }
          }}
        >
          {children}
        </a>
        {after}
      </span>
      <small className="goes" id={line}>
        <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M5 2H2v8h8V7M7 1.5h3.5V5M10.5 1.5 5.5 6.5" /></svg>
        <span>Opens {opens ?? destination(href)} on GitHub</span>
      </small>
    </span>
  );
}
