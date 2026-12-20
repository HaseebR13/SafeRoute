import React, { Suspense, lazy, useCallback, useMemo, useState } from 'react';
import { useFormik } from 'formik';
import * as Yup from 'yup';
import {
  ArrowDownTrayIcon,
  CheckCircleIcon,
  ExclamationTriangleIcon,
  PlusIcon,
  ShieldExclamationIcon,
  XCircleIcon,
} from '@heroicons/react/24/outline';
import { AppShell } from '../app-shell/index.js';
import {
  Alert,
  Card,
  EmptyState,
  LoadingState,
  SeverityBadge,
  StatCard,
  StateBadge,
  EMERGENCY_TYPES,
  dataApi,
  usePolling,
  formatMinutes,
  formatTime,
  formatWeightSourceLabel,
  isStaleTimestamp,
  waitMinutes,
} from '../../shared/index.js';

const MapView = lazy(() =>
  import('../../shared/components/MapView.jsx').then((m) => ({ default: m.MapView })),
);

const incidentSchema = Yup.object({
  node: Yup.string().required('Select an incident location.'),
  kind: Yup.string().required('Choose an emergency type.'),
  severity: Yup.number().integer().min(1).max(5).required('Select severity 1–5.'),
});

const overrideSchema = Yup.object({
  reason: Yup.string()
    .trim()
    .min(3, 'Enter a reason of at least 3 characters.')
    .max(200, 'Reason must be 200 characters or fewer.')
    .required('A reason is required to override the recommendation.'),
});

export function DispatcherPage() {
  const [board, setBoard] = useState(null);
  const [mapData, setMapData] = useState({ sites: [], roads: [] });
  const [loading, setLoading] = useState(true);
  const [lastSyncAt, setLastSyncAt] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [plan, setPlan] = useState(null);
  const [preferUnit, setPreferUnit] = useState('');
  const [preferHospital, setPreferHospital] = useState('');
  const [notice, setNotice] = useState({ tone: 'info', text: '' });
  const [filter, setFilter] = useState('all');
  const [showOverrideModal, setShowOverrideModal] = useState(false);

  const loadAll = useCallback(async () => {
    try {
      const [b, m] = await Promise.all([dataApi.getBoard(), dataApi.getMap()]);
      setBoard(b);
      setMapData(m);
      setLastSyncAt(new Date().toISOString());
    } catch {
      // AppShell displays the connection banner cleanly.
    } finally {
      setLoading(false);
    }
  }, []);

  usePolling(loadAll);

  const siteLabelMap = useMemo(
    () => new Map((mapData.sites || []).map((s) => [s.id, s.label || s.id])),
    [mapData.sites],
  );

  const kinds = useMemo(
    () => (Array.isArray(board?.kinds) && board.kinds.length > 0 ? board.kinds : EMERGENCY_TYPES),
    [board],
  );

  const incidents = useMemo(() => board?.incidents || [], [board]);
  const units = useMemo(() => board?.units || [], [board]);
  const hospitals = useMemo(() => board?.hospitals || [], [board]);

  const queue = useMemo(() => {
    if (Array.isArray(board?.queue) && board.queue.length > 0 && typeof board.queue[0] === 'string') {
      return board.queue.map((id) => incidents.find((i) => i.id === id)).filter(Boolean);
    }
    return incidents
      .filter((i) => i.state === 'Registered')
      .sort((a, b) => b.severity - a.severity || new Date(a.created) - new Date(b.created));
  }, [board, incidents]);

  const rerouteCases = useMemo(
    () =>
      incidents.filter(
        (i) =>
          (i.decision === 'Reselect' || i.decision === 'Reject' || i.state === 'Reselect') &&
          !['Closed', 'Cancelled'].includes(i.state),
      ),
    [incidents],
  );

  const filteredIncidents = useMemo(() => {
    if (filter === 'queued') return queue;
    if (filter === 'active') return incidents.filter((i) => !['Registered', 'Closed', 'Cancelled'].includes(i.state));
    if (filter === 'closed') return incidents.filter((i) => ['Closed', 'Cancelled'].includes(i.state));
    return incidents;
  }, [incidents, queue, filter]);

  const selectedIncident = useMemo(
    () => incidents.find((i) => i.id === selectedId) || null,
    [incidents, selectedId],
  );

  const incidentForm = useFormik({
    enableReinitialize: true,
    initialValues: {
      node: mapData.sites[0]?.id || '',
      kind: kinds[0] || EMERGENCY_TYPES[0],
      severity: 4,
    },
    validationSchema: incidentSchema,
    onSubmit: async (values, { resetForm }) => {
      try {
        const created = await dataApi.registerIncident(values);
        setNotice({ tone: 'success', text: `Case ${created.id} added to the Priority Queue.` });
        resetForm({ values });
        await loadAll();
        if (created?.id) await previewIncident(created.id, '', '');
      } catch (err) {
        setNotice({ tone: 'error', text: err.message });
      }
    },
  });

  const overrideForm = useFormik({
    initialValues: { reason: '' },
    validationSchema: overrideSchema,
    onSubmit: async (values, { resetForm }) => {
      await commitDispatch(values.reason);
      resetForm();
      setShowOverrideModal(false);
    },
  });

  async function previewIncident(id, unitId = preferUnit, hospitalId = preferHospital) {
    setSelectedId(id);
    setNotice({ tone: 'info', text: '' });
    try {
      const result = await dataApi.previewPlan(id, { unitId, hospitalId });
      setPlan(result);
    } catch (err) {
      setPlan(null);
      setNotice({ tone: 'error', text: err.message });
    }
  }

  async function commitDispatch(reason = '') {
    if (!selectedIncident || !plan?.token) return;
    try {
      await dataApi.confirmDispatch(selectedIncident.id, {
        revision: selectedIncident.revision,
        token: plan.token,
        unitId: preferUnit || plan.unitId,
        hospitalId: preferHospital || plan.hospitalId,
        reason,
      });
      setNotice({
        tone: 'success',
        text: `Dispatch confirmed for ${selectedIncident.id}: ${plan.unitId} assigned to ${plan.hospitalId}.`,
      });
      setPlan(null);
      setPreferUnit('');
      setPreferHospital('');
      await loadAll();
    } catch (err) {
      setNotice({ tone: 'error', text: err.message });
    }
  }

  async function cancelIncident(inc) {
    if (!inc) return;
    try {
      await dataApi.updateIncidentState(inc.id, { state: 'Cancelled', revision: inc.revision });
      setNotice({ tone: 'warning', text: `Case ${inc.id} has been cancelled.` });
      if (selectedId === inc.id) {
        setSelectedId(null);
        setPlan(null);
      }
      await loadAll();
    } catch (err) {
      setNotice({ tone: 'error', text: err.message });
    }
  }

  const availableUnits = units.filter((u) => u.available);
  const openHospitals = hospitals.filter((h) => h.er && h.beds > 0);
  const totalFreeBeds = openHospitals.reduce((sum, h) => sum + h.beds, 0);
  const isOverride = Boolean(preferUnit || preferHospital);
  const routeJourney = plan?.dijkstra || plan?.astar || null;
  const trafficSourceLabel = formatWeightSourceLabel(board?.weightSource);
  const trafficStale = board?.weightTime ? isStaleTimestamp(board.weightTime, 5) : false;
  const trafficHealthy = Boolean(board && !String(board.weightSource || '').toLowerCase().includes('static'));

  return (
    <AppShell
      trafficHealthy={trafficHealthy}
      trafficLabel={board ? `Traffic: ${trafficSourceLabel}` : 'Traffic: Waiting'}
      lastSyncAt={lastSyncAt}
      onRefresh={loadAll}
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">Dispatcher Console</h1>
            <p className="text-sm text-slate-500">
              Log incoming calls, review recommended routes and ETAs, and confirm ambulance assignments.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {board && (
              <span
                className={`rounded-full border px-2.5 py-1 text-[11px] font-medium ${
                  trafficStale
                    ? 'border-[#D97706]/30 bg-[#D97706]/10 text-[#92400E]'
                    : 'border-[#E2E8F0] bg-white text-slate-600'
                }`}
              >
                {trafficSourceLabel}
                {board.weightTime ? ` · ${formatTime(board.weightTime)}` : ''}
                {trafficStale ? ' (Stale)' : ''}
              </span>
            )}
            <button
              type="button"
              onClick={() => dataApi.downloadIncidentsCsv()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <ArrowDownTrayIcon className="h-4 w-4" />
              Export CSV
            </button>
          </div>
        </div>

        <Alert tone={notice.tone} message={notice.text} />

        {/* Hospital-Rejection Reroute Banner */}
        {rerouteCases.length > 0 && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#DC2626]/30 bg-[#DC2626]/10 px-4 py-3.5 text-sm text-[#991B1B]"
          >
            <div className="flex items-start gap-2.5">
              <ExclamationTriangleIcon className="mt-0.5 h-5 w-5 shrink-0" />
              <div>
                <p className="font-semibold">
                  Hospital declined arrival — reroute confirmation required
                </p>
                <p className="text-xs">
                  {rerouteCases.map((c) => c.id).join(', ')} needs a replacement destination hospital. The assigned ambulance remains on hold.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => previewIncident(rerouteCases[0].id, '', '')}
              className="rounded-lg bg-[#DC2626] px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
            >
              Review New Hospital
            </button>
          </div>
        )}

        {loading && !board ? (
          <LoadingState label="Connecting to dispatch board…" />
        ) : (
          <>
            {/* Summary KPIs */}
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              <StatCard label="Priority Queue" value={queue.length} hint="Urgent calls first" tone="amber" />
              <StatCard
                label="Active Calls"
                value={incidents.filter((i) => !['Registered', 'Closed', 'Cancelled'].includes(i.state)).length}
                hint="Assigned or in progress"
                tone="blue"
              />
              <StatCard
                label="Available Units"
                value={`${availableUnits.length}/${units.length}`}
                hint="Ready to dispatch"
                tone="emerald"
              />
              <StatCard
                label="Open ER Beds"
                value={totalFreeBeds}
                hint={`${openHospitals.length} accepting hospitals`}
                tone="emerald"
              />
            </div>

            <div className="grid gap-6 xl:grid-cols-3">
              <div className="space-y-4 xl:col-span-2">
                <Suspense fallback={<LoadingState label="Loading map…" />}>
                  <MapView
                    sites={mapData.sites}
                    roads={mapData.roads}
                    units={units}
                    hospitals={hospitals}
                    incidents={incidents}
                    plan={plan}
                    selectedIncidentId={selectedId}
                    onSelectSite={(siteId) => incidentForm.setFieldValue('node', siteId)}
                  />
                </Suspense>

                {/* Route Preview — plain operational labels (no algorithm jargon) */}
                {plan && selectedIncident && (
                  <Card
                    title={`Recommended Route · ${selectedIncident.id}`}
                    subtitle={plan.message}
                    action={
                      plan.status === 'ready_for_confirmation' ? (
                        <div className="flex flex-wrap gap-2">
                          {isOverride ? (
                            <button
                              type="button"
                              onClick={() => setShowOverrideModal(true)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-[#D97706] px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-700"
                            >
                              <ShieldExclamationIcon className="h-4 w-4" />
                              Confirm Override
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => commitDispatch()}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-[#059669] px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                            >
                              <CheckCircleIcon className="h-4 w-4" />
                              Confirm Dispatch
                            </button>
                          )}
                        </div>
                      ) : null
                    }
                  >
                    {plan.status !== 'ready_for_confirmation' ? (
                      <Alert tone="error" message={plan.message || 'No available route right now.'} />
                    ) : (
                      <div className="space-y-4">
                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                          <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3">
                            <div className="text-[11px] text-slate-500">Assigned Unit</div>
                            <div className="mt-1 text-sm font-bold text-slate-900">{plan.unitId}</div>
                          </div>
                          <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3">
                            <div className="text-[11px] text-slate-500">Destination Hospital</div>
                            <div className="mt-1 text-sm font-bold text-slate-900">{plan.hospitalId}</div>
                          </div>
                          <div className="rounded-lg border border-[#1D4ED8]/20 bg-[#1D4ED8]/5 p-3">
                            <div className="text-[11px] text-[#1D4ED8]">To Scene ETA</div>
                            <div className="mt-1 text-sm font-bold text-[#1D4ED8]">
                              {formatMinutes(routeJourney?.toPatient?.minutes)}
                            </div>
                          </div>
                          <div className="rounded-lg border border-[#059669]/20 bg-[#059669]/5 p-3">
                            <div className="text-[11px] text-[#059669]">To Hospital ETA</div>
                            <div className="mt-1 text-sm font-bold text-[#059669]">
                              {formatMinutes(routeJourney?.toHospital?.minutes)}
                            </div>
                          </div>
                        </div>

                        <div className="grid gap-3 sm:grid-cols-2">
                          <div>
                            <label htmlFor="override-unit" className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                              Change Ambulance
                            </label>
                            <select
                              id="override-unit"
                              value={preferUnit}
                              onChange={(e) => {
                                const val = e.target.value;
                                setPreferUnit(val);
                                previewIncident(selectedIncident.id, val, preferHospital);
                              }}
                              className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-2 text-xs"
                            >
                              <option value="">Recommended ({plan.unitId})</option>
                              {availableUnits.map((u) => (
                                <option key={u.id} value={u.id}>
                                  {u.id} — {u.label}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label htmlFor="override-hospital" className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                              Change Hospital
                            </label>
                            <select
                              id="override-hospital"
                              value={preferHospital}
                              onChange={(e) => {
                                const val = e.target.value;
                                setPreferHospital(val);
                                previewIncident(selectedIncident.id, preferUnit, val);
                              }}
                              className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-2 text-xs"
                            >
                              <option value="">Recommended ({plan.hospitalId})</option>
                              {openHospitals.map((h) => (
                                <option key={h.id} value={h.id}>
                                  {h.id} — {h.label} ({h.beds} free beds)
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>

                        <p className="text-[11px] text-slate-500">
                          Traffic speeds: {formatWeightSourceLabel(plan.weightSource)}
                          {plan.asOf ? ` · Updated ${formatTime(plan.asOf)} PKT` : ''}. Preview does not reserve resources until you confirm.
                        </p>
                      </div>
                    )}
                  </Card>
                )}
              </div>

              {/* Right Column: Registration Form + Priority Queue */}
              <div className="space-y-4">
                <Card title="New Emergency Call" subtitle="Pick a location on the map or list below">
                  {mapData.sites.length === 0 ? (
                    <EmptyState
                      title="No locations loaded"
                      description="Connect to the SafeRoute API to register new emergency calls."
                    />
                  ) : (
                    <form onSubmit={incidentForm.handleSubmit} className="space-y-3" noValidate>
                      <div>
                        <label htmlFor="inc-node" className="block text-xs font-semibold text-slate-700">
                          Location
                        </label>
                        <select
                          id="inc-node"
                          name="node"
                          value={incidentForm.values.node}
                          onChange={incidentForm.handleChange}
                          className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
                        >
                          {mapData.sites.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.label || s.id}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label htmlFor="inc-kind" className="block text-xs font-semibold text-slate-700">
                          Emergency Type
                        </label>
                        <select
                          id="inc-kind"
                          name="kind"
                          value={incidentForm.values.kind}
                          onChange={incidentForm.handleChange}
                          className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
                        >
                          {kinds.map((t) => (
                            <option key={t} value={t}>
                              {t}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label htmlFor="inc-severity" className="block text-xs font-semibold text-slate-700">
                          Urgency (1–5)
                        </label>
                        <select
                          id="inc-severity"
                          name="severity"
                          value={incidentForm.values.severity}
                          onChange={incidentForm.handleChange}
                          className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
                        >
                          <option value={5}>P5 — Critical</option>
                          <option value={4}>P4 — High</option>
                          <option value={3}>P3 — Moderate</option>
                          <option value={2}>P2 — Low</option>
                          <option value={1}>P1 — Minor</option>
                        </select>
                      </div>

                      <button
                        type="submit"
                        className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#1D4ED8] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#1E40AF]"
                      >
                        <PlusIcon className="h-4 w-4" />
                        Log Call &amp; Preview Route
                      </button>
                    </form>
                  )}
                </Card>

                <Card title="Priority Queue" subtitle="Highest urgency and longest wait first">
                  {queue.length === 0 ? (
                    <EmptyState
                      title="No queued calls"
                      description="Waiting emergency calls will appear here automatically."
                    />
                  ) : (
                    <div className="space-y-2.5">
                      {queue.map((inc, idx) => (
                        <div
                          key={inc.id}
                          className={`rounded-lg border p-3 transition ${
                            selectedId === inc.id
                              ? 'border-[#1D4ED8] bg-[#1D4ED8]/5 ring-1 ring-[#1D4ED8]/20'
                              : 'border-[#E2E8F0] bg-[#F8FAFC]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => previewIncident(inc.id, '', '')}
                            className="w-full text-left"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-bold text-slate-900">
                                #{idx + 1} · {inc.id}
                              </span>
                              <SeverityBadge level={inc.severity} />
                            </div>
                            <p className="mt-1 text-xs font-medium text-slate-700">{inc.kind}</p>
                            <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500">
                              <span>{siteLabelMap.get(inc.node) || inc.node}</span>
                              <span>Wait {waitMinutes(inc.created).toFixed(0)}m</span>
                            </div>
                          </button>
                          <div className="mt-2 flex justify-end border-t border-[#E2E8F0] pt-2">
                            <button
                              type="button"
                              onClick={() => cancelIncident(inc)}
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#DC2626] hover:underline"
                            >
                              <XCircleIcon className="h-3.5 w-3.5" />
                              Cancel Call
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>
              </div>
            </div>

            {/* Case History Table */}
            <Card
              title="Case Board"
              subtitle="All active, queued, and closed calls"
              action={
                <div className="flex flex-wrap gap-1.5">
                  {['all', 'queued', 'active', 'closed'].map((key) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setFilter(key)}
                      className={`rounded-lg px-2.5 py-1 text-xs font-semibold capitalize ${
                        filter === key ? 'bg-[#1D4ED8] text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      {key}
                    </button>
                  ))}
                </div>
              }
            >
              {filteredIncidents.length === 0 ? (
                <EmptyState
                  title="No cases match this filter"
                  description="Calls recorded through the API will appear here."
                />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#E2E8F0] text-slate-500">
                        <th className="py-2 pr-3 font-semibold">Case</th>
                        <th className="py-2 px-3 font-semibold">Location</th>
                        <th className="py-2 px-3 font-semibold">Type</th>
                        <th className="py-2 px-3 font-semibold">Urgency</th>
                        <th className="py-2 px-3 font-semibold">Status</th>
                        <th className="py-2 px-3 font-semibold">Unit / Hospital</th>
                        <th className="py-2 px-3 font-semibold">Updated</th>
                        <th className="py-2 pl-3 font-semibold text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0]">
                      {filteredIncidents.map((inc) => (
                        <tr key={inc.id} className="hover:bg-[#F8FAFC]">
                          <td className="py-2.5 pr-3">
                            <button
                              type="button"
                              onClick={() => previewIncident(inc.id, '', '')}
                              className="font-semibold text-[#1D4ED8] hover:underline"
                            >
                              {inc.id}
                            </button>
                          </td>
                          <td className="py-2.5 px-3 text-slate-700">{siteLabelMap.get(inc.node) || inc.node}</td>
                          <td className="py-2.5 px-3 text-slate-700">{inc.kind}</td>
                          <td className="py-2.5 px-3"><SeverityBadge level={inc.severity} /></td>
                          <td className="py-2.5 px-3">
                            <StateBadge state={inc.decision === 'Reselect' || inc.decision === 'Reject' ? 'Reselect' : inc.state} />
                          </td>
                          <td className="py-2.5 px-3 text-slate-600">
                            {inc.unitId || '—'} / {inc.hospitalId || '—'}
                          </td>
                          <td className="py-2.5 px-3 text-slate-500">{formatTime(inc.updated)} PKT</td>
                          <td className="py-2.5 pl-3 text-right">
                            {!['Closed', 'Cancelled'].includes(inc.state) ? (
                              <button
                                type="button"
                                onClick={() => cancelIncident(inc)}
                                className="font-semibold text-[#DC2626] hover:underline"
                              >
                                Cancel
                              </button>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          </>
        )}
      </div>

      {showOverrideModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
          role="dialog"
          aria-label="Confirm Manual Change"
        >
          <form
            onSubmit={overrideForm.handleSubmit}
            className="w-full max-w-md space-y-4 rounded-xl border border-[#E2E8F0] bg-white p-6 shadow-xl"
          >
            <div>
              <h3 className="text-base font-bold text-slate-900">Override Reason Required</h3>
              <p className="mt-1 text-xs text-slate-500">
                Explain why you are selecting {preferUnit || plan?.unitId} / {preferHospital || plan?.hospitalId} for {selectedIncident?.id}.
              </p>
            </div>
            <div>
              <label htmlFor="override-reason" className="block text-xs font-semibold text-slate-700">
                Reason (3–200 characters)
              </label>
              <textarea
                id="override-reason"
                name="reason"
                rows={3}
                value={overrideForm.values.reason}
                onChange={overrideForm.handleChange}
                placeholder="e.g. Unit is closer via an alternate side road."
                className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
              />
              {overrideForm.errors.reason && (
                <p className="mt-1 text-xs font-medium text-[#DC2626]">{overrideForm.errors.reason}</p>
              )}
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowOverrideModal(false)}
                className="rounded-lg border border-[#E2E8F0] px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[#D97706] px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-700"
              >
                Confirm Dispatch
              </button>
            </div>
          </form>
        </div>
      )}
    </AppShell>
  );
}
