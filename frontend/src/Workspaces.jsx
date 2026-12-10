import { ValidatedForm, Control, Input, Select, choice, freeBeds, yup } from './forms.jsx';
import React, { useEffect, useState, useRef } from 'react';
import {
  TruckIcon as Ambulance,
  BuildingOffice2Icon as Building2,
  MapPinIcon as MapPin,
  PlusIcon as Plus,
  SignalIcon as Radio,
} from '@heroicons/react/24/outline';
import {
  api,
  Button,
  Card,
  closed,
  Dialog,
  Empty,
  ErrorLine,
  Field,
  Header,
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

export function ResourceLists({ kind, board, map, siteName, user, refresh }) {
  const fleet = kind === 'Fleet',
    rows = fleet ? board.units : board.hospitals,
    [add, setAdd] = useState(false),
    [cap, setCap] = useState(null);
  const a = useAction();
  async function create(data) {
    await api('/admin/resources/' + (fleet ? 'units' : 'hospitals'), {
      label: data.label.trim(),
      node: data.node,
      beds: Number(data.beds || 0),
      er: true,
    });
    setAdd(false);
    await refresh();
  }
  return (
    <>
      <Header
        title={fleet ? 'Ambulance fleet' : 'Hospitals'}
        description={
          fleet
            ? 'Unit availability, assignments and last reported positions.'
            : 'Emergency department capacity across the service area.'
        }
      >
        {user.role === 'Admin' && (
          <Button onClick={() => setAdd(true)}>
            <Plus width={15} height={15} /> {fleet ? 'Add ambulance' : 'Add hospital'}
          </Button>
        )}
      </Header>
      <div className="resource-grid">
        {rows.map((r) => (
          <Card key={r.id}>
            <div className="body stack">
              <div className="spread">
                <span className={'tile-icon ' + (fleet ? 'blue' : 'green')}>
                  {fleet ? <Ambulance width={24} height={24} /> : <Building2 width={24} height={24} />}
                </span>
                <Pill tone={(fleet ? r.available : r.er) ? 'green' : 'gray'}>
                  {fleet
                    ? r.available
                      ? 'Available'
                      : board.incidents.some((i) => i.unitId === r.id && i.active)
                        ? 'Assigned'
                        : 'Off duty'
                    : r.er
                      ? 'ER open'
                      : 'ER closed'}
                </Pill>
              </div>
              <div>
                <small className="mono">{r.id}</small>
                <h3>{r.label}</h3>
                <span className="muted">
                  <MapPin width={13} height={13} /> {siteName(r.node)}
                </span>
              </div>
              <div className="kv">
                {fleet ? (
                  <>
                    <span>Last position</span>
                    <b>{time(r.seen)} PKT</b>
                    <span>Tracking</span>
                    <b>{Date.now() - Date.parse(r.seen) > 30000 ? 'Last known' : 'Current'}</b>
                  </>
                ) : (
                  <>
                    <span>Unreserved beds</span>
                    <b>{r.beds}</b>
                    <span>Last reported</span>
                    <b>{time(r.updated)} PKT</b>
                  </>
                )}
              </div>
              {user.role === 'Admin' &&
                (fleet ? (
                  <Button
                    secondary
                    disabled={a.busy || board.incidents.some((i) => i.unitId === r.id && i.active)}
                    onClick={() =>
                      a.run(async () => {
                        await api('/admin/units/' + r.id + '/availability', { available: !r.available });
                        await refresh();
                      })
                    }
                  >
                    {r.available ? 'Set off duty' : 'Set available'}
                  </Button>
                ) : (
                  <Button secondary onClick={() => setCap(r)}>
                    Update capacity
                  </Button>
                ))}
            </div>
          </Card>
        ))}
      </div>
      <ErrorLine error={a.error} />
      {add && (
        <Dialog title={fleet ? 'Add ambulance' : 'Add hospital'} onClose={() => setAdd(false)}>
          <ValidatedForm
            initialValues={{ label: '', node: 'depot', beds: 4 }}
            schema={yup.object({
              label: yup.string().trim().required('Enter a display name.').min(2).max(80),
              node: choice(
                map.sites.map((s) => s.id),
                'Choose a mapped location.',
              ),
              beds: freeBeds,
            })}
            onSubmit={(values) => a.run(() => create(values))}
          >
            <Field label="Display name">
              <Input name="label" required minLength={2} maxLength={80} />
            </Field>
            <Field label="Station or location">
              <Control name="node">
                {(field, helpers) => (
                  <SiteSelect map={map} {...field} onChange={(id) => helpers.setValue(id)} />
                )}
              </Control>
            </Field>
            {!fleet && (
              <Field label="Free beds">
                <Input type="number" name="beds" min="0" max="1000" required />
              </Field>
            )}
            <Button disabled={a.busy}>Save resource</Button>
            <ErrorLine error={a.error} />
          </ValidatedForm>
        </Dialog>
      )}
      {cap && (
        <Dialog title={'Capacity · ' + cap.label} onClose={() => setCap(null)}>
          <Capacity
            hospital={board.hospitals.find((h) => h.id === cap.id) || cap}
            refresh={async () => {
              setCap(null);
              await refresh();
            }}
          />
        </Dialog>
      )}
    </>
  );
}
function Capacity({ hospital, refresh }) {
  const [stamp, setStamp] = useState(hospital.updated);
  const a = useAction();
  const changed = hospital.updated !== stamp;
  return (
    <ValidatedForm
      initialValues={{ beds: hospital.beds, er: hospital.er }}
      schema={yup.object({ beds: freeBeds, er: yup.boolean().required() })}
      onSubmit={({ beds, er }) =>
        a.run(async () => {
          if (changed) return;
          await api('/hospitals/' + hospital.id + '/capacity', { beds: Number(beds), er, updated: stamp });
          await refresh();
        })
      }
    >
      {(form) => (
        <>
          <Field label="Free beds, excluding reservations">
            <Input name="beds" type="number" min="0" max="1000" />
          </Field>
          <label className="check">
            <input type="checkbox" name="er" checked={form.values.er} onChange={form.handleChange} />{' '}
            Emergency department open
          </label>
          {changed && (
            <button
              type="button"
              className="link"
              onClick={() => {
                form.resetForm({ values: { beds: hospital.beds, er: hospital.er } });
                setStamp(hospital.updated);
              }}
            >
              Load latest capacity ({hospital.beds} free beds)
            </button>
          )}
          <Button disabled={a.busy || changed}>Save capacity</Button>
          <ErrorLine error={a.error} />
        </>
      )}
    </ValidatedForm>
  );
}
export function HospitalDesk({ board, refresh }) {
  const hospital = board.hospitals[0],
    a = useAction();
  if (!hospital)
    return (
      <Empty title="Hospital account is ready">
        Ask an administrator to link this account to a hospital in Accounts.
      </Empty>
    );
  const incoming = board.incidents.filter((i) => !closed(i));
  return (
    <>
      <Header title={hospital.label} description="Hospital arrivals and emergency department capacity.">
        <Pill tone={hospital.er ? 'green' : 'gray'}>{hospital.er ? 'ER open' : 'ER closed'}</Pill>
      </Header>
      <div className="detail-grid">
        <Card title="Incoming arrivals" icon={Ambulance}>
          {incoming.length ? (
            <div className="body stack">
              {incoming.map((i) => (
                <div className="arrival" key={i.id}>
                  <div className="spread">
                    <strong>{i.id}</strong>
                    <Severity level={i.severity} />
                  </div>
                  <div className="kv">
                    <span>ETA</span>
                    <b>{minute(i.etaMinutes)}</b>
                    <span>Journey</span>
                    <State state={i.state} />
                    <span>Decision</span>
                    <b>{i.decision}</b>
                  </div>
                  {i.state !== 'HospitalArrived' && (
                    <div className="buttons">
                      {i.decision === 'Awaiting' && (
                        <Button
                          disabled={a.busy}
                          onClick={() =>
                            a.run(async () => {
                              await api('/incidents/' + i.id + '/decision', {
                                decision: 'Accept',
                                revision: i.revision,
                              });
                              await refresh();
                            })
                          }
                        >
                          Accept arrival
                        </Button>
                      )}
                      <Button
                        secondary
                        disabled={a.busy}
                        onClick={() =>
                          a.run(async () => {
                            await api('/incidents/' + i.id + '/decision', {
                              decision: 'Reject',
                              revision: i.revision,
                            });
                            await refresh();
                          })
                        }
                      >
                        Decline arrival
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <Empty title="No incoming arrivals">Confirmed dispatches to your hospital appear here.</Empty>
          )}
          <ErrorLine error={a.error} />
        </Card>
        <Card title="Bed availability" icon={Building2}>
          <div className="body">
            <Capacity key={hospital.id} hospital={hospital} refresh={refresh} />
          </div>
        </Card>
      </div>
    </>
  );
}
export function DriverDesk({ board, map, refresh, siteName }) {
  const unit = board.units[0],
    item = board.incidents.find((i) => !closed(i)),
    a = useAction();
  const [auto, setAuto] = useState(false),
    latest = useRef({}),
    [teleError, showTeleError] = useState('');
  latest.current = { unit, item, refresh };
  useEffect(() => {
    if (!auto) return;
    let alive = true,
      working = false;
    const timer = setInterval(async () => {
      const { unit, item, refresh } = latest.current;
      if (!alive || working || !unit) return;
      const legs = item?.route?.dijkstra,
        leg =
          item?.state === 'EnRoute'
            ? legs?.toPatient
            : item?.state === 'Transporting'
              ? legs?.toHospital
              : null;
      let node = unit.node;
      if (leg?.reachable && leg.path.length > 1) {
        const idx = leg.path.indexOf(node);
        node = leg.path[Math.max(0, Math.min(idx + 1, leg.path.length - 1))];
      }
      working = true;
      try {
        await api('/driver/position', { node });
        if (alive) await refresh();
      } catch (e) {
        if (alive) {
          showTeleError(e.message);
          setAuto(false);
        }
      } finally {
        working = false;
      }
    }, 2000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [auto]);
  if (!unit)
    return (
      <Empty title="Driver account is ready">
        Ask an administrator to link this account to an ambulance in Accounts.
      </Empty>
    );
  const next = {
    Assigned: ['EnRoute', 'Acknowledge and depart'],
    EnRoute: ['AtScene', 'Arrive at scene'],
    AtScene: ['Transporting', 'Start transport'],
    Transporting: ['HospitalArrived', 'Arrive at hospital'],
  }[item?.state];
  const legs = item?.route?.dijkstra;
  const paths = [
    ...(legs?.toPatient?.path || []).slice(1).map((n, i) => [legs.toPatient.path[i], n]),
    ...(legs?.toHospital?.path || []).slice(1).map((n, i) => [legs.toHospital.path[i], n]),
  ];
  return (
    <>
      <Header
        title={unit.id + ' · ' + unit.label}
        description={'Last reported at ' + siteName(unit.node) + ' · ' + time(unit.seen) + ' PKT'}
      >
        <Pill tone={unit.available ? 'green' : 'blue'}>
          {unit.available ? 'Available' : item ? 'On assignment' : 'Off duty'}
        </Pill>
      </Header>
      <div className="detail-grid">
        <MapCard map={map} board={board} route={legs} />
        <Card title="Current assignment" icon={Ambulance}>
          <div className="body stack">
            {item ? (
              <>
                <div className="spread">
                  <strong>
                    {item.id} · {item.kind}
                  </strong>
                  <State state={item.state} />
                </div>
                <div className="kv">
                  <span>Patient location</span>
                  <b>{siteName(item.node)}</b>
                  <span>Destination</span>
                  <b>
                    {board.hospitals.find((h) => h.id === item.hospitalId)?.label || 'Awaiting destination'}
                  </b>
                  <span>Hospital response</span>
                  <b>{stateName(item.decision)}</b>
                </div>
                {legs && (
                  <div className="leg-grid">
                    <div>
                      <small>To patient</small>
                      <strong>{minute(legs.toPatient.minutes)}</strong>
                    </div>
                    <div>
                      <small>To hospital</small>
                      <strong>{minute(legs.toHospital.minutes)}</strong>
                    </div>
                  </div>
                )}
                {next && (
                  <Button
                    disabled={
                      a.busy ||
                      (['Transporting', 'HospitalArrived'].includes(next[0]) && item.decision !== 'Accepted')
                    }
                    onClick={() =>
                      a.run(async () => {
                        await api('/incidents/' + item.id + '/state', {
                          state: next[0],
                          revision: item.revision,
                        });
                        await refresh();
                      })
                    }
                  >
                    {next[1]}
                  </Button>
                )}
                {next?.[0] === 'Transporting' && item.decision !== 'Accepted' && (
                  <small>Waiting for hospital acceptance.</small>
                )}
                {paths.length > 0 && (
                  <details>
                    <summary>Route and road blockage</summary>
                    <ValidatedForm
                      key={paths.map((pair) => pair.join('/')).join(',')}
                      initialValues={{ road: paths[0].join('/') }}
                      schema={yup.object({
                        road: choice(
                          paths.map((pair) => pair.join('/')),
                          'Choose a segment on this route.',
                        ),
                      })}
                      onSubmit={({ road }) =>
                        a.run(async () => {
                          const [from, to] = road.split('/');
                          await api('/roads', { from, to, blocked: true });
                          await refresh();
                        })
                      }
                    >
                      <Field label="Road segment">
                        <Select name="road">
                          {paths.map(([x, y], i) => (
                            <option key={i} value={x + '/' + y}>
                              {siteName(x)} → {siteName(y)}
                            </option>
                          ))}
                        </Select>
                      </Field>
                      <Button secondary>Report blocked road</Button>
                    </ValidatedForm>
                  </details>
                )}
              </>
            ) : (
              <Empty title="No active assignment">Your next dispatch order appears here.</Empty>
            )}
            <ErrorLine error={a.error} />
          </div>
        </Card>
      </div>
      <Card title="Position updates" icon={Radio}>
        <div className="body stack">
          <label className="check">
            <input
              type="checkbox"
              checked={auto}
              onChange={(e) => {
                showTeleError('');
                setAuto(e.target.checked);
              }}
            />{' '}
            Simulate position every 2 seconds
          </label>
          <ValidatedForm
            className="inline"
            initialValues={{ node: unit.node }}
            schema={yup.object({
              node: choice(
                map.sites.map((s) => s.id),
                'Choose a mapped position.',
              ),
            })}
            onSubmit={(values) =>
              a.run(async () => {
                await api('/driver/position', values);
                await refresh();
              })
            }
          >
            <Field label="Manual location">
              <Control name="node">
                {(field, helpers) => (
                  <SiteSelect map={map} {...field} onChange={(id) => helpers.setValue(id)} />
                )}
              </Control>
            </Field>
            <Button secondary disabled={a.busy || auto}>
              Send position
            </Button>
          </ValidatedForm>
          <ErrorLine error={teleError} />
        </div>
      </Card>
    </>
  );
}
