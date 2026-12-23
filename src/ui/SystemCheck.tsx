import { useEffect, useState } from 'react';
import { migrate } from '../core/db/migrations';
import type { SqlDb } from '../core/db/sqldb';
import { credentials, isTauri, openAppDatabase, type CredentialStatus, type SelfTestReport } from '../app/platform';
import pulls from '../fixtures/spike/pulls.json';

type State = 'pending' | 'ok' | 'fail' | 'na';
interface Check {
  id: string;
  label: string;
  state: State;
  detail: string;
}

const lamp: Record<State, string> = { pending: 'wait', ok: 'ok', fail: 'fail', na: 'unknown' };

async function sqliteRoundTrip(db: SqlDb): Promise<string> {
  const version = await migrate(db);
  const value = `check-${Date.now()}`;
  await db.batch([
    {
      sql: `INSERT INTO app_meta (key, value, updated_at) VALUES ('system-check', ?, ?)
            ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      params: [value, new Date().toISOString()],
    },
  ]);
  const rows = await db.select<{ value: string }>("SELECT value FROM app_meta WHERE key = 'system-check'");
  if (rows[0]?.value !== value) throw new Error('the value read back did not match the value written');
  return `${db.engine}. Schema version ${version}. Wrote and read one row.`;
}

/** The six Phase 0 spike checks, run live so they can be repeated on any machine. */
export function SystemCheck() {
  const [checks, setChecks] = useState<Check[]>([
    { id: 'shell', label: 'Desktop shell', state: 'pending', detail: '' },
    { id: 'react', label: 'React and TypeScript render', state: 'ok', detail: 'This panel is React.' },
    { id: 'sqlite', label: 'SQLite create and read', state: 'pending', detail: '' },
    { id: 'credential', label: 'Credential store', state: 'pending', detail: '' },
    { id: 'fixture', label: 'Local GitHub fixture', state: 'ok', detail: `${pulls.length} pull requests loaded from a recorded response.` },
  ]);
  const [selftest, setSelftest] = useState<SelfTestReport | null>(null);

  const update = (id: string, state: State, detail: string) =>
    setChecks((list) => list.map((c) => (c.id === id ? { ...c, state, detail } : c)));

  useEffect(() => {
    update('shell', isTauri() ? 'ok' : 'na', isTauri() ? 'Running inside a Tauri window.' : 'Running in a browser. Open the desktop app to check the native shell.');
    openAppDatabase()
      .then(sqliteRoundTrip)
      .then((d) => update('sqlite', 'ok', d))
      .catch((e: unknown) => update('sqlite', 'fail', String(e)));
    credentials
      .status()
      .then((s: CredentialStatus | null) => {
        if (!s) return update('credential', 'na', 'Browser build: no native credential store.');
        update('credential', s.secure ? 'ok' : 'na', `${s.store}. GitHub token stored: ${s.token_present ? 'yes' : 'no'}. Run the self-test to prove a round trip.`);
      })
      .catch((e: unknown) => update('credential', 'fail', String(e)));
  }, []);

  const runSelftest = async () => {
    const report = await credentials.selftest();
    setSelftest(report);
    if (report) update('credential', report.passed && report.secure ? 'ok' : report.passed ? 'na' : 'fail', `${report.store}. Self-test ${report.passed ? 'passed' : 'failed'}.`);
  };

  return (
    <div className="system-check">
      <ul className="check-list">
        {checks.map((c) => (
          <li key={c.id} data-check={c.id} data-state={c.state}>
            <span className={`lamp ${lamp[c.state]}`} role="img" aria-label={c.state} />
            <span className="mono">{c.label}</span>
            <span className="muted">{c.detail}</span>
          </li>
        ))}
      </ul>
      {isTauri() && (
        <p>
          <button type="button" className="action" onClick={runSelftest}>
            Run credential self-test
          </button>
        </p>
      )}
      {selftest && (
        <ol className="check-list" aria-label="Credential self-test steps">
          {selftest.steps.map((s) => (
            <li key={s.name}>
              <span className={`lamp ${s.ok ? 'ok' : 'fail'}`} role="img" aria-label={s.ok ? 'ok' : 'failed'} />
              <span className="mono">{s.name}</span>
              <span className="muted">{s.detail}</span>
            </li>
          ))}
        </ol>
      )}
      <details>
        <summary>Fixture sample</summary>
        <pre className="mono">{JSON.stringify(pulls, null, 2)}</pre>
      </details>
    </div>
  );
}
