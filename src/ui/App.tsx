import { useState } from 'react';
import { Panel } from './Panel';
import { SystemCheck } from './SystemCheck';

export function App() {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({ check: true });
  const toggle = (id: string) => setExpanded((s) => ({ ...s, [id]: !s[id] }));
  return (
    <main className="dashboard">
      <h1 className="brand">
        NEON<b>//</b>OPS
      </h1>
      <Panel title="System check" meta="Phase 0 spike" expanded={!!expanded.check} onToggle={() => toggle('check')}>
        <SystemCheck />
      </Panel>
    </main>
  );
}
