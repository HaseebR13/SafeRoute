import { ValidatedForm, Input, Select, Control, choice, wholeNumber, yup } from './forms.jsx';
import React, { useEffect, useState } from 'react';
import {
  HeartIcon as Activity,
  ArrowUpRightIcon as ArrowUpRight,
  ChartBarIcon as BarChart3,
  CalendarDaysIcon as CalendarClock,
  ArrowDownTrayIcon as Download,
  ShareIcon as GitFork,
  ClockIcon as History,
  ChatBubbleLeftRightIcon as MessageSquare,
  PlusIcon as Plus,
  MapIcon as Route,
  PaperAirplaneIcon as Send,
  UsersIcon as Users,
} from '@heroicons/react/24/outline';
import {
  api,
  Button,
  Card,
  date,
  Dialog,
  Empty,
  ErrorLine,
  Field,
  Header,
  minute,
  Pill,
  time,
  useAction,
} from './common.jsx';
import DispatchReplay from './DispatchReplay.jsx';

export function Analytics({ siteName }) {
  const [lab, set] = useState(null),
    [series, select] = useState(''),
    [range, setRange] = useState(null),
    [bench, setBench] = useState(null);
  const a = useAction();
  useEffect(() => {
    a.run(async () => {
      const l = await api('/analytics');
      set(l);
      select(l.series[0].name);
    });
  }, []);
  if (!lab)
    return (
      <>
        <Header title="Analytics" />
        <ErrorLine error={a.error} />
        <p>Loading measurements…</p>
      </>
    );
  const ev = lab.evaluation,
    selected = lab.series.find((s) => s.name === series);
  return (
    <>
      <Header
        title="Analytics"
        description="Traffic prediction, route benchmarks and communication network measurements."
      >
        <a className="secondary button" href="/api/reports/incidents.csv">
          <Download width={15} height={15} /> Incident history
        </a>
      </Header>
      <DispatchReplay siteName={siteName} />
      <div className="detail-grid">
        <Card title="Travel speed prediction" icon={BarChart3}>
          <div className="body stack">
            <p>
              Predicted speed compared with observed speed on the final {ev.test.toLocaleString()} simulated
              records. The preceding {ev.train.toLocaleString()} records trained the models.
            </p>
            <div className="metric-bars">
              {['baseline', 'forest'].map((m) => (
                <div key={m}>
                  <span>{m === 'forest' ? 'Random Forest' : 'Historical mean'}</span>
                  <div>
                    <i
                      style={{
                        width:
                          (ev.metrics[m].rmse / Math.max(ev.metrics.baseline.rmse, ev.metrics.forest.rmse)) *
                            100 +
                          '%',
                      }}
                    />
                  </div>
                  <b>
                    {ev.metrics[m].rmse} <small>RMSE</small>
                  </b>
                </div>
              ))}
            </div>
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    <th>Model</th>
                    <th>MAE (km/h)</th>
                    <th>RMSE (km/h)</th>
                    <th>R²</th>
                  </tr>
                </thead>
                <tbody>
                  {Object.entries(ev.metrics).map(([name, m]) => (
                    <tr key={name}>
                      <td>{name === 'forest' ? 'Random Forest' : 'Historical mean'}</td>
                      <td>{m.mae}</td>
                      <td>{m.rmse}</td>
                      <td>{m.r2}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <small>
              {ev.version} · Time-ordered holdout from {date(ev.split)}
            </small>
          </div>
        </Card>
        <Card title="Traffic speed by interval" icon={CalendarClock}>
          <div className="body">
            <ValidatedForm
              key={series}
              initialValues={{ series, first: 0, last: Math.min(47, selected.count - 1) }}
              schema={yup.object({
                series: choice(
                  lab.series.map((entry) => entry.name),
                  'Choose a road series.',
                ),
                first: wholeNumber(0, selected.count - 1, 'Enter a sample number in this series.'),
                last: wholeNumber(0, selected.count - 1, 'Enter a sample number in this series.').min(
                  yup.ref('first'),
                  'The last sample must follow or equal the first.',
                ),
              })}
              onSubmit={(values) =>
                a.run(async () => setRange(await api('/analytics/interval?' + new URLSearchParams(values))))
              }
            >
              <Field label="Road segment">
                <Control name="series">
                  {(field) => (
                    <select
                      {...field}
                      onChange={(e) => {
                        select(e.target.value);
                        setRange(null);
                      }}
                    >
                      {lab.series.map((s) => (
                        <option key={s.name}>{s.name}</option>
                      ))}
                    </select>
                  )}
                </Control>
              </Field>
              <div className="fields2">
                <Field label="First half-hour sample">
                  <Input type="number" name="first" min="0" max={selected.count - 1} required />
                </Field>
                <Field label="Last sample (inclusive)">
                  <Input type="number" name="last" min="0" max={selected.count - 1} required />
                </Field>
              </div>
              <Button secondary disabled={a.busy}>
                Calculate average
              </Button>
              {range && (
                <div className="result">
                  <b>{range.averageKph.toFixed(2)} km/h</b>
                  <small>
                    {range.samples} observations · {date(range.start)} {time(range.start)} – {date(range.end)}{' '}
                    {time(range.end)}
                  </small>
                </div>
              )}
            </ValidatedForm>
          </div>
        </Card>
      </div>
      <Card title="Network simulation" icon={GitFork}>
        <div className="body">
          <p>Ten seeded runs per scenario. Delay and loss are measured from simulated message deliveries.</p>
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  {[
                    'Scenario',
                    'Sent',
                    'Loss',
                    'Mean delay',
                    '95th percentile',
                    'Throughput',
                    'Mean hops',
                    'Recovery',
                  ].map((t) => (
                    <th key={t}>{t}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {lab.network.scenarios.map((s) => (
                  <tr key={s.code}>
                    <td>{s.name}</td>
                    <td>{s.sent}</td>
                    <td>{s.lossPct}%</td>
                    <td>{s.meanMs} ms</td>
                    <td>{s.p95Ms} ms</td>
                    <td>{s.kbps} kb/s</td>
                    <td>{s.hops}</td>
                    <td>{s.recoveryMs == null ? '—' : s.recoveryMs + ' ms'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </Card>
      <Card title="Routing benchmark" icon={Route}>
        <div className="body stack">
          <p>
            Compare Dijkstra and A* on the same generated graph, origin and destination. Times use seven warm
            runs.
          </p>
          <ValidatedForm
            className="inline"
            initialValues={{ size: '225' }}
            schema={yup.object({ size: choice(['225', '2500', '10000'], 'Choose a benchmark size.') })}
            onSubmit={({ size }) =>
              a.run(async () => setBench(await api('/analytics/benchmark?size=' + size)))
            }
          >
            <Field label="Graph size">
              <Select name="size">
                {[225, 2500, 10000].map((n) => (
                  <option value={n} key={n}>
                    {n.toLocaleString()} nodes
                  </option>
                ))}
              </Select>
            </Field>
            <Button secondary disabled={a.busy}>
              Run benchmark
            </Button>
          </ValidatedForm>
          {bench && (
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    <th>Algorithm</th>
                    <th>Graph</th>
                    <th>Expanded</th>
                    <th>Path cost</th>
                    <th>Median time</th>
                  </tr>
                </thead>
                <tbody>
                  {bench.results.map((r) => (
                    <tr key={r.algorithm}>
                      <td>{r.algorithm === 'astar' ? 'A*' : 'Dijkstra'}</td>
                      <td>{bench.size}</td>
                      <td>{r.nodes}</td>
                      <td>{minute(r.minutes)}</td>
                      <td>{r.medianMs.toFixed(3)} ms</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </Card>
      <ErrorLine error={a.error} />
    </>
  );
}

export function Assistant({ refresh, newCase }) {
  const [lines, set] = useState([]),
    a = useAction();
  const load = async () => set(await api('/chat'));
  useEffect(() => {
    a.run(load);
  }, []);
  useEffect(() => {
    const pending = lines.filter((line) => line.proposalStatus === 'pending');
    if (a.busy || !pending.length) return;
    const nextExpiry = Math.min(...pending.map((line) => Date.parse(line.expiresAt)));
    const delay = Math.max(1000, Math.min(30000, nextExpiry - Date.now()));
    let active = true;
    const timer = setInterval(async () => {
      try {
        const history = await api('/chat');
        if (active) set(history);
      } catch (error) {
        if (active) a.setError(error.message);
      }
    }, delay);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [lines, a.busy]);
  async function send(text) {
    await api('/chat', { text });
    await load();
    await refresh();
  }
  async function decide(id, decision) {
    try {
      await api('/chat/' + id + '/' + decision, {});
    } finally {
      await load();
    }
    if (decision === 'confirm') await refresh();
  }
  return (
    <>
      <Header
        title="Dispatch assistant"
        description="Check recorded operations, explain a route or draft an incident."
      />
      <Card title="Dispatcher conversation" icon={MessageSquare}>
        <div className="chat">
          <div className="chat-log" aria-live="polite">
            {!lines.length && (
              <Empty icon={MessageSquare} title="What do you need for this dispatch?">
                Ask about available units, hospital beds or a recorded incident ID.
              </Empty>
            )}
            {lines.map((l, i) => (
              <div className={'bubble ' + l.sender} key={i}>
                <small>
                  {l.sender === 'user' ? 'You' : 'SafeRoute'} · {time(l.at)} PKT
                </small>
                <p>{l.text}</p>
                {l.proposalStatus === 'pending' && (
                  <>
                    <small>Expires at {time(l.expiresAt)} PKT</small>
                    <div className="buttons">
                      <Button disabled={a.busy} onClick={() => a.run(() => decide(l.proposalId, 'confirm'))}>
                        Confirm proposal
                      </Button>
                      <Button
                        secondary
                        disabled={a.busy}
                        onClick={() => a.run(() => decide(l.proposalId, 'cancel'))}
                      >
                        Cancel proposal
                      </Button>
                    </div>
                  </>
                )}
                {l.proposalStatus === 'confirmed' && <small>Proposal confirmed</small>}
                {l.proposalStatus === 'cancelled' && <small>Proposal cancelled</small>}
                {l.proposalStatus === 'expired' && <small>Proposal expired</small>}
              </div>
            ))}
          </div>
          <div className="prompts">
            {[
              'Fleet status',
              'Hospital beds',
              'Show queue',
              'Draft road collision at Liberty Market severity 4',
            ].map((t) => (
              <button key={t} disabled={a.busy} onClick={() => a.run(() => send(t))}>
                {t} <ArrowUpRight width={13} height={13} />
              </button>
            ))}
          </div>
          <ValidatedForm
            className="chat-compose"
            initialValues={{ text: '' }}
            schema={yup.object({ text: yup.string().trim().required('Enter a message.').max(600) })}
            onSubmit={({ text }, form) =>
              a.run(async () => {
                await send(text.trim());
                form.resetForm();
              })
            }
          >
            {(form) => (
              <>
                <Input
                  name="text"
                  aria-label="Message"
                  placeholder="Message the dispatch assistant…"
                  maxLength={600}
                />
                <Button disabled={!form.values.text.trim() || a.busy}>
                  <Send width={16} height={16} /> Send
                </Button>
              </>
            )}
          </ValidatedForm>
          <ErrorLine error={a.error} />
          {a.error && (
            <Button secondary onClick={() => newCase()}>
              Open incident form
            </Button>
          )}
        </div>
      </Card>
    </>
  );
}
export function Admin({ board, map, siteName, refresh }) {
  const [users, setUsers] = useState([]),
    [audit, setAudit] = useState([]),
    [editing, edit] = useState(undefined);
  const [tab, select] = useState('Accounts'),
    a = useAction();
  async function load() {
    const [u, events] = await Promise.all([api('/admin/users'), api('/audit')]);
    setUsers(u);
    setAudit(events);
  }
  useEffect(() => {
    a.run(load);
  }, [tab]);
  function open(user) {
    edit(user || null);
  }
  async function save(value) {
    const body = {
      username: value.username,
      role: value.role,
      password: value.password || null,
      resourceId: value.resourceId || null,
    };
    if (editing) {
      Object.assign(body, { active: value.active, revision: editing.revision });
      await api('/admin/users/' + editing.username, body);
    } else await api('/admin/users', body);
    edit(undefined);
    await load();
    await refresh();
  }
  const resourcesFor = (role) =>
    role === 'Driver' ? board.units : role === 'Hospital' ? board.hospitals : [];
  const roadKey = (r) => r.from + '/' + r.to;
  const findRoad = (key) => map.roads.find((r) => roadKey(r) === key);
  const [importResult, setImportResult] = useState('');
  return (
    <>
      <Header
        title="Administration"
        description="Manage access, road availability and traffic model settings."
      >
        {tab === 'Accounts' && (
          <Button onClick={() => open(null)}>
            <Plus width={15} height={15} /> Add account
          </Button>
        )}
      </Header>
      <div className="tabs page-tabs">
        {['Accounts', 'Network settings', 'Audit log'].map((t) => (
          <button key={t} className={t === tab ? 'active' : ''} onClick={() => select(t)}>
            {t}
          </button>
        ))}
      </div>
      {tab === 'Accounts' && (
        <Card title="User accounts" icon={Users}>
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>Username</th>
                  <th>Role</th>
                  <th>Linked resource</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.username}>
                    <td>
                      <b>{u.username}</b>
                    </td>
                    <td>{u.role}</td>
                    <td>{u.resourceId || '—'}</td>
                    <td>
                      <Pill tone={u.active ? 'green' : 'gray'}>{u.active ? 'Active' : 'Inactive'}</Pill>
                    </td>
                    <td>
                      <button className="link" onClick={() => open(u)}>
                        Edit
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
      {tab === 'Network settings' && (
        <div className="detail-grid">
          <Card title="Directed roads" icon={Route}>
            <ValidatedForm
              className="body stack"
              initialValues={{
                road: findRoad('depot/junction')
                  ? 'depot/junction'
                  : map.roads[0]
                    ? roadKey(map.roads[0])
                    : '',
              }}
              schema={yup.object({ road: choice(map.roads.map(roadKey), 'Choose a mapped road.') })}
              onSubmit={({ road }) =>
                a.run(async () => {
                  const edge = findRoad(road);
                  await api('/roads', { from: edge.from, to: edge.to, blocked: !edge.blocked });
                  await refresh();
                  await load();
                })
              }
            >
              {({ values }) => {
                const edge = findRoad(values.road);
                return (
                  <>
                    <Field label="Road segment">
                      <Select name="road">
                        {map.roads.map((r) => (
                          <option key={r.from + '/' + r.to} value={r.from + '/' + r.to}>
                            {siteName(r.from)} → {siteName(r.to)}
                            {r.blocked ? ' · closed' : ''}
                          </option>
                        ))}
                      </Select>
                    </Field>
                    <span>
                      Current status <b>{edge?.blocked ? 'Closed' : 'Open'}</b>
                    </span>
                    <Button secondary disabled={a.busy || !edge}>
                      {edge?.blocked ? 'Reopen road' : 'Close road'}
                    </Button>
                  </>
                );
              }}
            </ValidatedForm>
          </Card>
          <Card title="Travel speed model" icon={Activity}>
            <ValidatedForm
              className="body stack"
              key={board.model}
              initialValues={{ model: board.model }}
              schema={yup.object({
                model: choice(['forest', 'baseline', 'static'], 'Choose a speed model.'),
              })}
              onSubmit={(values) =>
                a.run(async () => {
                  await api('/admin/model', values);
                  await refresh();
                  await load();
                })
              }
            >
              <Field label="Model">
                <Select name="model">
                  <option value="forest">Random Forest</option>
                  <option value="baseline">Historical mean</option>
                  <option value="static">Static speeds</option>
                </Select>
              </Field>
              <small>Current weight source · {board.weightSource}</small>
              <Button secondary disabled={a.busy}>
                Apply model
              </Button>
            </ValidatedForm>
          </Card>
        </div>
      )}
      {tab === 'Network settings' && (
        <Card title="Import map changes" icon={GitFork}>
          <ValidatedForm
            className="body stack"
            initialValues={{ graphFile: null }}
            schema={yup.object({
              graphFile: yup
                .mixed()
                .required('Choose a map changes JSON file.')
                .test('size', 'Choose a JSON file up to 60 KB.', (file) => !file || file.size <= 60000),
            })}
            onSubmit={({ graphFile }, form) =>
              a.run(async () => {
                const input = JSON.parse(await graphFile.text());
                const result = await api('/admin/graph', input);
                await refresh();
                await load();
                form.resetForm();
                setImportResult('Saved ' + result.sites + ' locations and ' + result.roads + ' roads.');
              })
            }
          >
            <p>
              Import up to 200 new or changed locations and directed roads. Existing references are preserved.
            </p>
            <details>
              <summary>JSON format</summary>
              <pre className="json-example">
                {JSON.stringify(
                  {
                    sites: [{ id: 'north-gate', label: 'North Gate', latitude: 31.561, longitude: 74.351 }],
                    roads: [
                      { from: 'incident', to: 'north-gate', lengthKm: 0.3, speedKph: 30, blocked: false },
                    ],
                  },
                  null,
                  2,
                )}
              </pre>
            </details>
            <Field label="Map changes JSON">
              <Control name="graphFile">
                {({ value, ...field }, helpers) => (
                  <input
                    {...field}
                    type="file"
                    accept="application/json,.json"
                    ref={(element) => {
                      if (element && !value) element.value = '';
                    }}
                    onChange={(event) => {
                      helpers.setValue(event.currentTarget.files[0] || null);
                      setImportResult('');
                    }}
                  />
                )}
              </Control>
            </Field>
            <div>
              <Button secondary disabled={a.busy}>
                Apply map changes
              </Button>
            </div>
            <output aria-live="polite">{importResult}</output>
          </ValidatedForm>
        </Card>
      )}
      {tab === 'Audit log' && (
        <Card
          title="Recent activity"
          icon={History}
          action={
            <button className="link" onClick={() => a.run(load)}>
              Refresh
            </button>
          }
        >
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>Time (PKT)</th>
                  <th>Actor</th>
                  <th>Event</th>
                  <th>Reference</th>
                  <th>Details</th>
                </tr>
              </thead>
              <tbody>
                {audit.map((e, i) => (
                  <tr key={i}>
                    <td>
                      {date(e.time)} {time(e.time)}
                    </td>
                    <td>{e.actor}</td>
                    <td>{e.topic}</td>
                    <td>{e.reference}</td>
                    <td>{e.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
      {editing !== undefined && (
        <Dialog title={editing ? 'Edit ' + editing.username : 'Add account'} onClose={() => edit(undefined)}>
          <ValidatedForm
            initialValues={{
              username: editing?.username || '',
              password: '',
              role: editing?.role || 'Dispatcher',
              resourceId: editing?.resourceId || '',
              active: editing?.active ?? true,
            }}
            schema={yup.object({
              username: editing
                ? yup.string()
                : yup
                    .string()
                    .trim()
                    .required('Enter a username.')
                    .matches(
                      /^[a-z0-9][a-z0-9._-]{2,39}$/i,
                      'Use 3–40 letters, digits, dots, underscores or hyphens, starting with a letter or digit.',
                    ),
              password: yup
                .string()
                .test(
                  'password',
                  'Use a password of 12–128 characters.',
                  (value) =>
                    (editing && !value) ||
                    Boolean(value?.trim() && value.length >= 12 && value.length <= 128),
                ),
              role: choice(['Dispatcher', 'Driver', 'Hospital', 'Admin'], 'Choose a role.'),
              resourceId: yup
                .string()
                .when('role', ([role], schema) =>
                  schema.oneOf(
                    ['', ...resourcesFor(role).map((r) => r.id)],
                    'Choose a resource for this role.',
                  ),
                ),
            })}
            onSubmit={(values) => a.run(() => save(values))}
          >
            {(form) => {
              const role = form.values.role,
                resources = resourcesFor(role);
              return (
                <>
                  {!editing && (
                    <Field label="Username">
                      <Input name="username" required minLength={3} maxLength={40} />
                    </Field>
                  )}
                  <Field label={editing ? 'New password (optional)' : 'Password'}>
                    <Input
                      name="password"
                      type="password"
                      autoComplete="new-password"
                      required={!editing}
                      minLength={12}
                      maxLength={128}
                    />
                  </Field>
                  <Field label="Role">
                    <Control name="role">
                      {(field) => (
                        <select
                          {...field}
                          onChange={(e) =>
                            form.setValues({ ...form.values, role: e.target.value, resourceId: '' })
                          }
                        >
                          {['Dispatcher', 'Driver', 'Hospital', 'Admin'].map((r) => (
                            <option key={r}>{r}</option>
                          ))}
                        </select>
                      )}
                    </Control>
                  </Field>
                  {resources.length > 0 && (
                    <Field label={role === 'Driver' ? 'Assigned ambulance' : 'Assigned hospital'}>
                      <Select name="resourceId">
                        <option value="">Link later</option>
                        {resources.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.id} · {r.label}
                          </option>
                        ))}
                      </Select>
                    </Field>
                  )}
                  {editing && (
                    <label className="check">
                      <input
                        type="checkbox"
                        name="active"
                        checked={form.values.active}
                        onChange={form.handleChange}
                      />{' '}
                      Active account
                    </label>
                  )}
                  <ErrorLine error={a.error} />
                  <Button disabled={a.busy}>Save account</Button>
                </>
              );
            }}
          </ValidatedForm>
        </Dialog>
      )}
      {editing === undefined && <ErrorLine error={a.error} />}
    </>
  );
}
