import React, { Suspense, lazy, useCallback, useMemo, useState } from 'react';
import {
  CheckBadgeIcon,
  MapPinIcon,
  NoSymbolIcon,
} from '@heroicons/react/24/outline';
import { AppShell } from '../app-shell/index.js';
import {
  Alert,
  Card,
  EmptyState,
  LoadingState,
  SeverityBadge,
  StateBadge,
  dataApi,
  useAuth,
  usePolling,
  formatTime,
} from '../../shared/index.js';

const MapView = lazy(() =>
  import('../../shared/components/MapView.jsx').then((m) => ({ default: m.MapView })),
);

const STEPS = ['Assigned', 'EnRoute', 'AtScene', 'Transporting', 'HospitalArrived'];

export function DriverPage() {
  const { user } = useAuth();
  const [board, setBoard] = useState(null);
  const [mapData, setMapData] = useState({ sites: [], roads: [] });
  const [loading, setLoading] = useState(true);
  const [lastSyncAt, setLastSyncAt] = useState(null);
  const [selectedRoadKey, setSelectedRoadKey] = useState('');
  const [selectedPosition, setSelectedPosition] = useState('');
  const [ackedKey, setAckedKey] = useState('');
  const [ackedAt, setAckedAt] = useState(null);
  const [message, setMessage] = useState({ tone: 'info', text: '' });

  const load = useCallback(async () => {
    try {
      const [b, m] = await Promise.all([dataApi.getBoard(), dataApi.getMap()]);
      setBoard(b);
      setMapData(m);
      setLastSyncAt(new Date().toISOString());
      if (!selectedRoadKey && m.roads.length) {
        setSelectedRoadKey(`${m.roads[0].from}::${m.roads[0].to}`);
      }
      if (!selectedPosition && m.sites.length) {
        setSelectedPosition(m.sites[0].id);
      }
    } catch {
      // Handled by AppShell offline banner.
    } finally {
      setLoading(false);
    }
  }, [selectedRoadKey, selectedPosition]);

  usePolling(load);

  const unitId = user?.resourceId || '';
  const unit = useMemo(() => (board?.units || []).find((u) => u.id === unitId), [board, unitId]);
  const activeCase = useMemo(
    () =>
      (board?.incidents || []).find(
        (i) => i.unitId === unitId && !['Closed', 'Cancelled'].includes(i.state),
      ) || null,
    [board, unitId],
  );

  const currentAckKey = activeCase ? `${activeCase.id}:${activeCase.revision}:${activeCase.hospitalId}` : '';
  const needsAck = Boolean(activeCase && currentAckKey !== ackedKey);

  async function handleAcknowledge() {
    if (!activeCase) return;
    try {
      if (unit?.node) await dataApi.reportPosition(unit.node);
      setAckedKey(currentAckKey);
      setAckedAt(new Date().toISOString());
      setMessage({ tone: 'success', text: `Acknowledged dispatch / route update for ${activeCase.id}.` });
      await load();
    } catch (err) {
      setMessage({ tone: 'error', text: err.message });
    }
  }

  async function advanceState(nextState) {
    if (!activeCase) return;
    try {
      await dataApi.updateIncidentState(activeCase.id, {
        state: nextState,
        revision: activeCase.revision,
      });
      setMessage({ tone: 'success', text: `Status updated to ${nextState}.` });
      await load();
    } catch (err) {
      setMessage({ tone: 'error', text: err.message });
    }
  }

  async function handlePositionUpdate() {
    if (!selectedPosition) return;
    try {
      await dataApi.reportPosition(selectedPosition);
      setMessage({ tone: 'success', text: 'Current location updated.' });
      await load();
    } catch (err) {
      setMessage({ tone: 'error', text: err.message });
    }
  }

  async function handleRoadToggle(blocked) {
    if (!selectedRoadKey) return;
    const [from, to] = selectedRoadKey.split('::');
    try {
      await dataApi.setRoadBlocked({ from, to, blocked });
      setMessage({
        tone: blocked ? 'warning' : 'success',
        text: `Road marked ${blocked ? 'closed' : 'open'}. Dispatchers will see the updated route.`,
      });
      await load();
    } catch (err) {
      setMessage({ tone: 'error', text: err.message });
    }
  }

  const stepIndex = activeCase ? STEPS.indexOf(activeCase.state) : -1;
  const nextStep = stepIndex >= 0 && stepIndex < STEPS.length - 1 ? STEPS[stepIndex + 1] : null;
  const siteLabelMap = new Map((mapData.sites || []).map((s) => [s.id, s.label || s.id]));

  return (
    <AppShell lastSyncAt={lastSyncAt} onRefresh={load}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Driver Console</h1>
          <p className="text-sm text-slate-500">
            {unitId ? (
              <>Assigned ambulance: <strong className="text-slate-800">{unitId}</strong></>
            ) : (
              'No ambulance linked yet. Contact an administrator to link this account to a unit.'
            )}
          </p>
        </div>

        <Alert tone={message.tone} message={message.text} />

        {needsAck && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#1D4ED8]/30 bg-[#1D4ED8]/10 px-4 py-3 text-sm text-[#1E3A8A]"
          >
            <div className="flex items-center gap-2">
              <CheckBadgeIcon className="h-5 w-5 shrink-0" />
              <span className="font-medium">
                New dispatch or route update received for <strong>{activeCase.id}</strong>.
              </span>
            </div>
            <button
              type="button"
              onClick={handleAcknowledge}
              className="rounded-lg bg-[#1D4ED8] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#1E40AF]"
            >
              Acknowledge Dispatch / Route Update
            </button>
          </div>
        )}

        {loading && !board ? (
          <LoadingState label="Connecting to driver console…" />
        ) : (
          <div className="grid gap-6 lg:grid-cols-3">
            <div className="lg:col-span-2">
              <Suspense fallback={<LoadingState label="Loading map…" />}>
                <MapView
                  sites={mapData.sites}
                  roads={mapData.roads}
                  units={board?.units || []}
                  hospitals={board?.hospitals || []}
                  incidents={activeCase ? [activeCase] : []}
                  plan={activeCase?.route || null}
                  selectedIncidentId={activeCase?.id}
                  height={420}
                />
              </Suspense>
            </div>

            <div className="space-y-4">
              <Card
                title="Current Assignment"
                subtitle={unit ? `Last update: ${formatTime(unit.seen)} PKT` : 'Waiting for assignment'}
              >
                {!activeCase ? (
                  <EmptyState
                    title="No active call"
                    description="You will be notified here when a call is assigned to your ambulance."
                  />
                ) : (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-slate-900">{activeCase.id}</span>
                      <div className="flex items-center gap-1.5">
                        <SeverityBadge level={activeCase.severity} />
                        <StateBadge state={activeCase.state} />
                      </div>
                    </div>

                    <div className="space-y-1 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs">
                      <p><span className="font-semibold">Emergency:</span> {activeCase.kind}</p>
                      <p><span className="font-semibold">Location:</span> {siteLabelMap.get(activeCase.node) || activeCase.node}</p>
                      <p><span className="font-semibold">Hospital:</span> {activeCase.hospitalId || 'Pending confirmation'}</p>
                      {ackedAt && !needsAck && (
                        <p className="text-[#059669] font-medium">
                          Acknowledged at {formatTime(ackedAt)} PKT
                        </p>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={handleAcknowledge}
                      className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#1D4ED8]/30 bg-[#1D4ED8]/10 px-3 py-2 text-xs font-semibold text-[#1D4ED8] hover:bg-[#1D4ED8]/15"
                    >
                      <CheckBadgeIcon className="h-4 w-4" />
                      {needsAck ? 'Acknowledge Dispatch / Route Update' : 'Re-acknowledge Route Update'}
                    </button>

                    <div className="grid grid-cols-2 gap-2">
                      {STEPS.map((st, idx) => (
                        <div
                          key={st}
                          className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold ${
                            idx <= stepIndex
                              ? 'border-[#1D4ED8]/30 bg-[#1D4ED8]/10 text-[#1D4ED8]'
                              : 'border-[#E2E8F0] bg-white text-slate-400'
                          }`}
                        >
                          {idx + 1}. {st}
                        </div>
                      ))}
                    </div>

                    {nextStep && (
                      <button
                        type="button"
                        onClick={() => advanceState(nextStep)}
                        className="w-full rounded-lg bg-[#1D4ED8] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#1E40AF]"
                      >
                        Mark {nextStep}
                      </button>
                    )}
                  </div>
                )}
              </Card>

              <Card title="Update Location" subtitle="Report your ambulance's current point">
                {mapData.sites.length === 0 ? (
                  <p className="text-xs text-slate-500">Locations will appear once connected to the API.</p>
                ) : (
                  <div className="space-y-2.5">
                    <select
                      aria-label="Current location"
                      value={selectedPosition}
                      onChange={(e) => setSelectedPosition(e.target.value)}
                      className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs"
                    >
                      {mapData.sites.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.label || s.id}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={handlePositionUpdate}
                      className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Send Location Update
                    </button>
                  </div>
                )}
              </Card>

              <Card title="Report Closed Road" subtitle="Alert dispatchers about blocked streets">
                {mapData.roads.length === 0 ? (
                  <p className="text-xs text-slate-500">Roads will appear once connected to the API.</p>
                ) : (
                  <div className="space-y-3">
                    <select
                      aria-label="Road segment"
                      value={selectedRoadKey}
                      onChange={(e) => setSelectedRoadKey(e.target.value)}
                      className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs"
                    >
                      {mapData.roads.map((r) => (
                        <option key={`${r.from}::${r.to}`} value={`${r.from}::${r.to}`}>
                          {(siteLabelMap.get(r.from) || r.from)} → {(siteLabelMap.get(r.to) || r.to)}
                          {r.blocked ? ' (Closed)' : ''}
                        </option>
                      ))}
                    </select>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => handleRoadToggle(true)}
                        className="inline-flex items-center justify-center gap-1 rounded-lg bg-[#DC2626] px-3 py-2 text-xs font-semibold text-white hover:bg-red-700"
                      >
                        <NoSymbolIcon className="h-4 w-4" />
                        Mark Closed
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRoadToggle(false)}
                        className="inline-flex items-center justify-center gap-1 rounded-lg border border-[#059669]/30 bg-[#059669]/10 px-3 py-2 text-xs font-semibold text-[#065F46] hover:bg-[#059669]/15"
                      >
                        <MapPinIcon className="h-4 w-4" />
                        Mark Open
                      </button>
                    </div>
                  </div>
                )}
              </Card>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
