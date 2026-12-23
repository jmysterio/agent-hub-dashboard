import { useEffect, useState } from 'react';
import type { ConnectionReport, CredentialStatus, Desktop } from '../app/platform';
import { Lamp } from './Lamp';
import { Panel } from './Panel';
import { ExtLink } from './links';

const TOKEN_PAGE = 'https://github.com/settings/personal-access-tokens/new';

interface Props {
  desktop: Desktop | null;
  live: boolean;
  expanded: boolean;
  onToggle: () => void;
  /** Changes the data source. The app rebuilds itself afterwards. */
  onSwitch: (next: 'fixture' | 'live') => Promise<void>;
}

const message = (e: unknown) => (typeof e === 'string' ? e : e instanceof Error ? e.message : String(e));

/**
 * Where a person turns on live data. The token goes to Rust and is never shown again:
 * the field is emptied the moment it is sent, and nothing in this panel can read it back.
 */
export function ConnectionPanel({ desktop, live, expanded, onToggle, onSwitch }: Props) {
  const [status, setStatus] = useState<CredentialStatus | null>(null);
  const [report, setReport] = useState<ConnectionReport | null>(null);
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<'live' | 'fixture' | null>(null);

  useEffect(() => {
    if (!desktop) return;
    let current = true;
    desktop.credentials.status().then((s) => current && setStatus(s)).catch((e: unknown) => current && setProblem(message(e)));
    return () => void (current = false);
  }, [desktop]);

  const run = async (what: string, job: () => Promise<void>) => {
    setBusy(what);
    setProblem(null);
    setNote(null);
    try {
      await job();
    } catch (e) {
      setProblem(message(e));
    } finally {
      setBusy(null);
    }
  };

  const test = () =>
    run('test', async () => {
      const r = await desktop!.credentials.check();
      setReport(r);
      setStatus((s) => (s ? { ...s, token_present: r.token_present } : s));
    });

  const save = () => {
    const value = token;
    setToken(''); // gone from the page before anything else happens
    return run('save', async () => {
      setStatus(await desktop!.credentials.setToken(value));
      setReport(await desktop!.credentials.check());
    });
  };

  const remove = () =>
    run('remove', async () => {
      setStatus(await desktop!.credentials.clearToken());
      setReport(null);
      setNote(live ? 'Token removed. Live syncs will fail until you add a new one.' : 'Token removed.');
    });

  const meta = !desktop ? 'desktop app only' : live ? (report?.login ? `live, ${report.login}` : status?.token_present ? 'live, token stored' : 'live, no token') : status?.token_present ? 'token stored, still on fixtures' : 'fixture data';

  return (
    <Panel id="connection" title="Connection" className="wide connection" expanded={expanded} onToggle={onToggle} meta={meta}>
      {!desktop ? (
        <div className="conn">
          <p>
            You are looking at fixture data: a made-up GitHub with demo repositories. Live data needs the <b>desktop app</b>. A web page cannot keep a token out of reach of other scripts, so the desktop app stores it in Windows Credential Manager and makes the GitHub requests from inside the app.
          </p>
        </div>
      ) : (
        <div className="conn">
          <div className="conn-main">
            <p className="conn-lead">
              {live ? 'Showing live data from GitHub.' : 'Showing fixture data. Watch your own repositories by connecting a read-only token.'} NEON//OPS only reads. It cannot change anything on GitHub.
            </p>

            {status && !status.secure && (
              <p className="problem" role="note">
                This build keeps the token in memory only, so it disappears when the app closes. It is for development. On Windows the token goes into Windows Credential Manager.
              </p>
            )}

            <form
              className="tokenform"
              autoComplete="off"
              onSubmit={(e) => {
                e.preventDefault();
                if (token.trim()) void save();
              }}
            >
              <label htmlFor="gh-token">{status?.token_present ? 'Replace the token' : 'GitHub token'}</label>
              <div className="row">
                <input id="gh-token" type="password" value={token} onChange={(e) => setToken(e.target.value)} autoComplete="off" autoCapitalize="off" spellCheck={false} placeholder="github_pat_…" aria-describedby="gh-token-help" />
                <button type="submit" className="action" disabled={!token.trim() || busy !== null}>
                  {busy === 'save' ? 'Testing' : 'Save and test'}
                </button>
              </div>
              <p id="gh-token-help" className="hint">
                It goes straight to the app’s secure store and is never shown again. Nothing is sent anywhere except api.github.com.
              </p>
            </form>

            {problem && (
              <p className="problem" role="alert">
                {problem}
              </p>
            )}
            {note && (
              <p className="hint" role="status">
                {note}
              </p>
            )}

            {report && (
              <ul className="check-list conn-report" aria-label="Connection test">
                <li>
                  <span className={`lamp ${report.ok ? 'ok' : report.token_present ? 'fail' : 'unknown'}`} role="img" aria-label={report.ok ? 'ok' : 'not connected'} />
                  <span className="mono">{report.ok ? 'Connected' : 'Not connected'}</span>
                  <span className="muted">{report.message}</span>
                </li>
                {report.ok && report.expires && (
                  <li>
                    <Lamp kind="unknown" label="expiry" />
                    <span className="mono">Expires</span>
                    <span className="muted">{report.expires}</span>
                  </li>
                )}
                {report.ok && report.rate_remaining !== null && (
                  <li>
                    <Lamp kind="unknown" label="requests" />
                    <span className="mono">Requests left this hour</span>
                    <span className="muted">{report.rate_remaining.toLocaleString('en-US')}</span>
                  </li>
                )}
              </ul>
            )}
            {report?.ok && report.can_write && (
              <p className="problem" role="note">
                This is a classic token that can change your repositories. NEON//OPS never writes, but a fine-grained read-only token is safer. Create one with the steps on the right and replace this one.
              </p>
            )}

            <div className="conn-actions">
              {status?.token_present && (
                <button type="button" className="action" onClick={() => void test()} disabled={busy !== null}>
                  {busy === 'test' ? 'Testing' : 'Test connection'}
                </button>
              )}
              {status?.token_present && (
                <button type="button" className="danger" onClick={() => void remove()} disabled={busy !== null}>
                  Remove token
                </button>
              )}
              {!live && desktop && (
                <button type="button" className="primary" onClick={() => setConfirm('live')} disabled={!report?.ok || busy !== null} aria-describedby="live-hint">
                  Use live data
                </button>
              )}
              {live && (
                <button type="button" className="action" onClick={() => setConfirm('fixture')} disabled={busy !== null}>
                  Back to fixture data
                </button>
              )}
            </div>
            {!live && !report?.ok && (
              <p id="live-hint" className="hint">
                {status?.token_present ? 'Test the connection first. Live data unlocks when GitHub accepts the token.' : 'Save a token to unlock live data.'}
              </p>
            )}

            {confirm === 'live' && (
              <div className="confirm-box" role="alertdialog" aria-label="Switch to live data">
                <p>Switch to live data? This clears the demo data stored in this app. Nothing on GitHub changes, and your demo repository list is kept for when you come back. You then add the repositories you want to watch.</p>
                <button type="button" className="primary" onClick={() => void run('switch', () => onSwitch('live'))}>Switch to live data</button>{' '}
                <button type="button" onClick={() => setConfirm(null)}>Cancel</button>
              </div>
            )}
            {confirm === 'fixture' && (
              <div className="confirm-box" role="alertdialog" aria-label="Back to fixture data">
                <p>Go back to fixture data? This clears the live data stored in this app and shows the made-up repositories. Your live repository list is kept, and the token stays in the secure store.</p>
                <button type="button" className="primary" onClick={() => void run('switch', () => onSwitch('fixture'))}>Back to fixtures</button>{' '}
                <button type="button" onClick={() => setConfirm(null)}>Cancel</button>
              </div>
            )}
          </div>

          <div className="conn-steps">
            <h3>Make a read-only token</h3>
            <ol>
              <li>
                Open <ExtLink href={TOKEN_PAGE}>GitHub’s new fine-grained token page</ExtLink>. Name it NEON//OPS and pick an expiry.
              </li>
              <li>Under Repository access choose “Only select repositories” and pick the ones you want to watch.</li>
              <li>
                Under Repository permissions set these to <b>Read-only</b>: Metadata, Contents, Pull requests, Issues, Actions and Checks. Leave everything else on “No access”.
              </li>
              <li>Generate the token, copy it, paste it here.</li>
            </ol>
            <p className="hint">If a section shows a permission warning after syncing, that permission is missing. Add it to the token on GitHub; nothing here needs to change.</p>
          </div>
        </div>
      )}
    </Panel>
  );
}
