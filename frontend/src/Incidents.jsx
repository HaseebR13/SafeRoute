import { ValidatedForm, Control, Select, choice, wholeNumber, yup } from './forms.jsx';
import React, { useEffect, useState } from 'react';
import {
  ArrowRightIcon as ArrowRight,
  ClipboardDocumentListIcon as ClipboardList,
  ArrowDownTrayIcon as Download,
  PaperAirplaneIcon as Navigation,
  PlusIcon as Plus,
  MapIcon as Route,
  ShieldCheckIcon as ShieldCheck,
} from '@heroicons/react/24/outline';
import {
  api,
  Button,
  Card,
  closed,
  date,
  Dialog,
  Empty,
  ErrorLine,
  Field,
  Header,
  key,
  minute,
  Pill,
  Severity,
  SiteSelect,
  State,
  stateName,
  time,
  useAction,
} from './common.jsx';
import MapCard from './Map.jsx';

export function NewIncident({ map, board, node = 'incident', done, close }) {
  const [actionKey] = useState(key),
    action = useAction();
  return (
    <Dialog title="Register incident" onClose={close}>
      <ValidatedForm
        initialValues={{ node, kind: board.kinds[0] || '', severity: 3 }}
        schema={yup.object({
          node: choice(
            map.sites.map((s) => s.id),
            'Choose a mapped incident location.',
          ),
          kind: choice(board.kinds, 'Choose an incident type.'),
          severity: wholeNumber(1, 5, 'Choose a severity from 1 to 5.'),
        })}
        onSubmit={(values) =>
          action.run(async () => {
            const item = await api('/incidents', { ...values, severity: Number(values.severity), actionKey });
            await done(item.id);
          })
        }
      >
        <Field label="Incident location">
          <Control name="node">
            {(field, helpers) => <SiteSelect map={map} {...field} onChange={(id) => helpers.setValue(id)} />}
          </Control>
        </Field>
        <Field label="Incident type">
          <Select name="kind">
            {board.kinds.map((k) => (
              <option key={k}>{k}</option>
            ))}
          </Select>
        </Field>
        <fieldset>
          <legend>Severity</legend>
          <Control name="severity">
            {(field, helpers) => (
              <div className="severity-picker">
                {[1, 2, 3, 4, 5].map((n) => (
                  <label key={n} className={field.value === n ? 'picked' : ''}>
                    <input
                      type="radio"
                      name="severity"
                      value={n}
                      checked={field.value === n}
                      onBlur={field.onBlur}
                      aria-describedby={field['aria-describedby']}
                      onChange={() => helpers.setValue(n)}
                    />
                    {n}
                  </label>
                ))}
              </div>
            )}
          </Control>
          <div className="spread hint">
            <span>Lower priority</span>
            <span>Highest priority</span>
          </div>
        </fieldset>
        <ErrorLine error={action.error} />
        <footer className="buttons">
          <Button type="button" secondary onClick={close}>
            Cancel
          </Button>
          <Button disabled={action.busy}>
            Register incident <ArrowRight width={15} height={15} />
          </Button>
        </footer>
      </ValidatedForm>
    </Dialog>
  );
}
export function CaseList({ items, siteName, open, compact = false }) {
  if (!items.length)
    return (
      <Empty title={compact ? 'Queue is clear' : 'No incidents here'}>
        {compact
          ? 'New incidents appear here in priority order.'
          : 'Registered incidents appear in this view.'}
      </Empty>
    );
  return (
    <div className="scroll">
      <table>
        <thead>
          <tr>
            <th>Incident</th>
            <th>Priority</th>
            <th>Location</th>
            {!compact && <th>Status</th>}
            <th>
              <span className="sr">Details</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {items.map((i) => (
            <tr key={i.id}>
              <td>
                <button className="id-link" onClick={() => open(i.id)}>
                  {i.id}
                </button>
                <small>{i.kind}</small>
              </td>
              <td>
                <Severity level={i.severity} />
              </td>
              <td>{siteName(i.node)}</td>
              {!compact && (
                <td>
                  <State state={i.state} />
                </td>
              )}
              <td>
                <button className="icon" aria-label={'Open ' + i.id} onClick={() => open(i.id)}>
                  <ArrowRight width={15} height={15} />
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
export function Incidents({ board, open, siteName, newCase }) {
  const [filter, set] = useState('Open'),
    [search, query] = useState('');
  const queue = board.queue.map((id) => board.incidents.find((i) => i.id === id));
  const items = (
    filter === 'Queue'
      ? queue
      : board.incidents.filter((i) => filter === 'All' || (filter === 'Open' ? !closed(i) : closed(i)))
  ).filter((i) =>
    [i.id, i.kind, siteName(i.node), i.state].join(' ').toLowerCase().includes(search.toLowerCase()),
  );
  return (
    <>
      <Header
        title="Incidents"
        description="Register emergencies, review priorities and follow each response."
      >
        <a className="secondary button" href="/api/reports/incidents.csv">
          <Download width={15} height={15} /> History
        </a>
        <Button onClick={() => newCase()}>
          <Plus width={16} height={16} /> New incident
        </Button>
      </Header>
      <Card>
        <div className="filter-bar">
          <div className="tabs">
            {['Open', 'Queue', 'History', 'All'].map((f) => (
              <button key={f} className={filter === f ? 'active' : ''} onClick={() => set(f)}>
                {f}
              </button>
            ))}
          </div>
          <input
            aria-label="Search incidents"
            placeholder="Search incidents…"
            value={search}
            onChange={(e) => query(e.target.value)}
          />
        </div>
        <CaseList items={items} open={open} siteName={siteName} />
      </Card>
    </>
  );
}
export function RouteCompare({ plan }) {
  if (!plan?.dijkstra) return null;
  return (
    <div className="compare">
      <div className="leg-grid">
        <div>
          <small>Unit → incident</small>
          <strong>{minute(plan.dijkstra.toPatient.minutes)}</strong>
        </div>
        <div>
          <small>Incident → hospital</small>
          <strong>{minute(plan.dijkstra.toHospital.minutes)}</strong>
        </div>
      </div>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              <th>Algorithm</th>
              <th>Total ETA</th>
              <th>Nodes</th>
              <th>Time</th>
            </tr>
          </thead>
          <tbody>
            {['dijkstra', 'astar'].map((k) => {
              const j = plan[k];
              return (
                <tr key={k}>
                  <td>{k === 'astar' ? 'A*' : 'Dijkstra'}</td>
                  <td>
                    {minute(
                      j.toPatient.reachable && j.toHospital.reachable
                        ? j.toPatient.minutes + j.toHospital.minutes
                        : null,
                    )}
                  </td>
                  <td>{j.toPatient.nodesExpanded + j.toHospital.nodesExpanded}</td>
                  <td>{(j.toPatient.elapsedMs + j.toHospital.elapsedMs).toFixed(3)} ms</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <small className="hint">
        Weights from {plan.weightSource} · {time(plan.asOf)} PKT
      </small>
    </div>
  );
}
export function CaseDetail({ item, board, map, siteName, refresh, back }) {
  const [preview, setPlan] = useState(null),
    [custom, override] = useState(false);
  const [cancel, askCancel] = useState(false),
    [receipt, setReceipt] = useState(key);
  const [records, setRecords] = useState([]),
    [recordError, setRecordError] = useState('');
  useEffect(() => {
    let active = true;
    if (item.assigned)
      api('/incidents/' + item.id + '/dispatches')
        .then((r) => {
          if (active) {
            setRecords(r);
            setRecordError('');
          }
        })
        .catch((e) => {
          if (active) setRecordError(e.message);
        });
    return () => {
      active = false;
    };
  }, [item.id, item.revision]);
  const a = useAction(),
    plan = preview || (closed(item) && records[0]?.plan) || item.route,
    canPlan = !closed(item) && item.state !== 'HospitalArrived';
  const queue = item.state === 'Registered';
  async function calc({ unit, hospital }) {
    setPlan(null);
    const params = new URLSearchParams();
    if (custom && unit) params.set('unitId', unit);
    if (custom && hospital) params.set('hospitalId', hospital);
    const next = await api('/incidents/' + item.id + '/plan?' + params);
    setPlan(next);
    setReceipt(key());
  }
  async function confirm({ unit, hospital, reason }) {
    await api('/incidents/' + item.id + '/confirm', {
      token: preview.token,
      revision: item.revision,
      actionKey: receipt,
      unitId: custom && unit ? unit : null,
      hospitalId: custom && hospital ? hospital : null,
      reason: reason || null,
    });
    setPlan(null);
    override(false);
    await refresh();
  }
  const change = (state) =>
    a.run(async () => {
      await api('/incidents/' + item.id + '/state', { state, revision: item.revision });
      askCancel(false);
      setPlan(null);
      await refresh();
    });
  return (
    <>
      <button className="back" onClick={back}>
        ← Incidents
      </button>
      <Header
        title={item.id + ' · ' + item.kind}
        description={
          siteName(item.node) + ' · Registered ' + date(item.created) + ' at ' + time(item.created) + ' PKT'
        }
      >
        <Severity level={item.severity} />
        <State state={item.state} />
      </Header>
      <div className="detail-grid">
        <MapCard map={map} board={board} route={plan?.dijkstra} />
        <Card title={queue ? 'Dispatch recommendation' : 'Dispatch record'} icon={Navigation}>
          <div className="body stack">
            <div className="kv">
              <span>Ambulance</span>
              <b>{plan?.unitId || item.unitId || 'Unassigned'}</b>
              <span>Destination</span>
              <b>
                {board.hospitals.find((h) => h.id === (plan?.hospitalId || item.hospitalId))?.label ||
                  'Unassigned'}
              </b>
              <span>Hospital decision</span>
              <b>{stateName(item.decision)}</b>
            </div>
            {item.decision === 'Reselect' && (
              <p className="warning">The hospital declined. Review and confirm a new destination.</p>
            )}
            {plan && (
              <>
                <p className={plan.dijkstra ? 'hint' : 'warning'}>{plan.message}</p>
                {plan.coverage && <p className="hint"><strong>Fleet coverage if {plan.unitId} leaves:</strong>{' '}
                  {plan.coverage.before} → {plan.coverage.after} of {plan.coverage.total} sampled locations
                  reachable within {plan.coverage.thresholdMinutes} minutes. Preview another available unit to compare.</p>}
                {plan.coverage?.lostSites?.length > 0 && <details><summary>Locations outside coverage after dispatch</summary>
                  <ul>{plan.coverage.lostSites.map((id) => <li key={id}>{siteName(id)}</li>)}</ul>
                </details>}
                <RouteCompare plan={plan} />
              </>
            )}
            {canPlan && (
              <ValidatedForm
                initialValues={{ unit: '', hospital: '', reason: '' }}
                schema={yup.object({
                  reason: yup
                    .string()
                    .trim()
                    .max(200)
                    .when(['unit', 'hospital'], ([unit, hospital], schema) =>
                      (custom && (unit || hospital)) || (!queue && item.decision !== 'Reselect')
                        ? schema.required('Enter an override reason.').min(3, 'Use at least 3 characters.')
                        : schema,
                    ),
                })}
                onSubmit={(values) => preview?.token && a.run(() => confirm(values))}
              >
                {(form) => (
                  <>
                    <label className="check">
                      <input
                        type="checkbox"
                        checked={custom}
                        onChange={(e) => {
                          override(e.target.checked);
                          setPlan(null);
                        }}
                      />{' '}
                      Select a unit or destination manually
                    </label>
                    {custom && (
                      <>
                        {['Registered', 'Assigned'].includes(item.state) && (
                          <Field label="Ambulance">
                            <select
                              value={form.values.unit}
                              onChange={(e) => {
                                form.setFieldValue('unit', e.target.value);
                                setPlan(null);
                              }}
                            >
                              <option value="">Recommended unit</option>
                              {board.units
                                .filter((u) => u.available || u.id === item.unitId)
                                .map((u) => (
                                  <option key={u.id}>{u.id}</option>
                                ))}
                            </select>
                          </Field>
                        )}
                        <Field label="Hospital">
                          <select
                            value={form.values.hospital}
                            onChange={(e) => {
                              form.setFieldValue('hospital', e.target.value);
                              setPlan(null);
                            }}
                          >
                            <option value="">Recommended hospital</option>
                            {board.hospitals.map((h) => (
                              <option key={h.id} value={h.id}>
                                {h.label} · {h.beds} free
                              </option>
                            ))}
                          </select>
                        </Field>
                      </>
                    )}
                    {(custom || (!queue && item.decision !== 'Reselect')) && (
                      <Field label="Override reason">
                        <Control name="reason">{(field) => <input {...field} maxLength={200} />}</Control>
                      </Field>
                    )}
                    <div className="buttons">
                      <Button
                        type="button"
                        secondary
                        disabled={a.busy}
                        onClick={() => a.run(() => calc(form.values))}
                      >
                        <Route width={16} height={16} />
                        {queue ? 'Find recommendation' : 'Review alternative'}
                      </Button>
                      {preview?.token && (
                        <Button type="submit" disabled={a.busy || form.isSubmitting}>
                          <ShieldCheck width={16} height={16} />
                          Confirm dispatch
                        </Button>
                      )}
                    </div>
                  </>
                )}
              </ValidatedForm>
            )}
            {item.state === 'HospitalArrived' && (
              <Button disabled={a.busy} onClick={() => change('Closed')}>
                Close incident
              </Button>
            )}
            {!closed(item) && (
              <button className="text-danger" onClick={() => askCancel(true)}>
                Cancel incident
              </button>
            )}
            <ErrorLine error={a.error || recordError} />
          </div>
        </Card>
      </div>
      {records.length > 0 && (
        <Card title="Confirmed dispatches" icon={ClipboardList}>
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>Confirmed (PKT)</th>
                  <th>Dispatcher</th>
                  <th>Unit → hospital</th>
                  <th>Estimated journey</th>
                  <th>Override reason</th>
                </tr>
              </thead>
              <tbody>
                {records.map((r, i) => (
                  <tr key={i}>
                    <td>
                      {date(r.confirmed)} {time(r.confirmed)}
                    </td>
                    <td>{r.actor}</td>
                    <td>
                      {r.plan.unitId} → {r.plan.hospitalId}
                    </td>
                    <td>{minute(r.plan.dijkstra.toPatient.minutes + r.plan.dijkstra.toHospital.minutes)}</td>
                    <td>{r.reason || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
      {cancel && (
        <Dialog title={'Cancel ' + item.id + '?'} onClose={() => askCancel(false)}>
          <p>Cancellation releases the ambulance and any reserved bed.</p>
          <div className="buttons">
            <Button secondary onClick={() => askCancel(false)}>
              Keep incident
            </Button>
            <Button danger disabled={a.busy} onClick={() => change('Cancelled')}>
              Confirm cancellation
            </Button>
          </div>
          <ErrorLine error={a.error} />
        </Dialog>
      )}
    </>
  );
}
