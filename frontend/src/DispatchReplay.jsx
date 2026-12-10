import React, { useState } from 'react';
import { api, Button, Card, ErrorLine, useAction } from './common.jsx';

const minutes = (value) => value == null ? '—' : value.toFixed(1);

export default function DispatchReplay({ siteName }) {
  const [scenario, setScenario] = useState('burst');
  const [report, setReport] = useState(null);
  const action = useAction();
  return (
    <Card title="Dispatch strategy replay">
      <div className="body stack">
        <p>Compare ten simulated calls using the same initial fleet, free beds, closures and road speeds.
          Each transport takes three minutes on scene and three at handoff. Units then become available at the hospital.</p>
        <label>Call pattern{' '}
          <select value={scenario} disabled={action.busy} onChange={(e) => { setScenario(e.target.value); setReport(null); }}>
            <option value="burst">Burst · one call per minute</option>
            <option value="quiet">Quiet · one call per 15 minutes</option>
          </select>
        </label>
        <Button disabled={action.busy} onClick={() => action.run(async () => setReport(await api('/analytics/dispatch-replay?scenario=' + scenario)))}>
          {action.busy ? 'Comparing…' : 'Run comparison'}
        </Button>
        <ErrorLine error={action.error} />
        {report && <>
          <p>Response includes queue time until arrival. The coverage strategy considers units within one minute of the fastest ETA and keeps the most sample locations within {report.threshold} minutes. Speeds: {report.weightSource}.</p>
          <div style={{ overflowX: 'auto' }}>
            <table><thead><tr><th>Strategy</th><th>Median (min)</th><th>90th percentile (min)</th><th>Queued then served</th><th>Unserved</th></tr></thead>
              <tbody>{report.results.map((r) => <tr key={r.policy}><td>{r.policy}</td><td>{minutes(r.median)}</td><td>{minutes(r.p90)}</td><td>{r.waited}</td><td>{r.unserved}</td></tr>)}</tbody>
            </table>
          </div>
          {report.results.map((r) => <details key={r.policy}><summary>{r.policy} · call details</summary>
            <div style={{ overflowX: 'auto' }}><table><thead><tr><th>Minute</th><th>Location</th><th>Unit → hospital</th><th>Response (min)</th><th>Coverage after</th></tr></thead>
              <tbody>{r.outcomes.map((c) => <tr key={c.number}><td>{c.reported}</td><td>{siteName(c.site)}</td><td>{c.unit ? c.unit + ' → ' + c.hospital : 'Unserved'}</td><td>{minutes(c.response)}</td><td>{c.remainingCoverage == null ? '—' : c.remainingCoverage + '/' + report.samples}</td></tr>)}</tbody>
            </table></div>
          </details>)}
        </>}
      </div>
    </Card>
  );
}
