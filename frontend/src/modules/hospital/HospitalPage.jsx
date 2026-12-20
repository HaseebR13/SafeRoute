import React, { useCallback, useMemo, useState } from 'react';
import { useFormik } from 'formik';
import * as Yup from 'yup';
import { CheckIcon, XMarkIcon } from '@heroicons/react/24/outline';
import { AppShell } from '../app-shell/index.js';
import {
  Alert,
  Card,
  EmptyState,
  LoadingState,
  SeverityBadge,
  StatCard,
  dataApi,
  useAuth,
  usePolling,
  formatMinutes,
  formatTime,
} from '../../shared/index.js';

const capacitySchema = Yup.object({
  beds: Yup.number()
    .typeError('Enter a whole number.')
    .integer('Free beds must be a whole number.')
    .min(0, 'Cannot be negative.')
    .max(1000, 'Maximum 1,000 beds.')
    .required('Free beds is required.'),
  er: Yup.boolean(),
});

export function HospitalPage() {
  const { user } = useAuth();
  const [board, setBoard] = useState(null);
  const [loading, setLoading] = useState(true);
  const [lastSyncAt, setLastSyncAt] = useState(null);
  const [notice, setNotice] = useState({ tone: 'info', text: '' });

  const hospitalId = user?.resourceId || '';

  const load = useCallback(async () => {
    try {
      setBoard(await dataApi.getBoard());
      setLastSyncAt(new Date().toISOString());
    } catch {
      // Offline banner displayed by AppShell.
    } finally {
      setLoading(false);
    }
  }, []);

  usePolling(load);

  const hospital = useMemo(
    () => (board?.hospitals || []).find((h) => h.id === hospitalId),
    [board, hospitalId],
  );

  // Incoming queue displays only non-personal details (case ID, ETA, urgency)
  const incoming = useMemo(() => {
    const items = board?.incidents || [];
    return items.filter(
      (i) =>
        (!hospitalId || !i.hospitalId || i.hospitalId === hospitalId) &&
        !['Closed', 'Cancelled'].includes(i.state),
    );
  }, [board, hospitalId]);

  const form = useFormik({
    enableReinitialize: true,
    initialValues: {
      beds: hospital?.beds ?? 0,
      er: hospital?.er ?? true,
    },
    validationSchema: capacitySchema,
    onSubmit: async (values) => {
      if (!hospitalId) {
        setNotice({ tone: 'error', text: 'No hospital is linked to this account.' });
        return;
      }
      try {
        await dataApi.updateHospitalCapacity(hospitalId, {
          beds: values.beds,
          er: values.er,
          updated: hospital?.updated || null,
        });
        setNotice({
          tone: 'success',
          text: `Capacity updated: ${values.beds} free beds, ER ${values.er ? 'Open' : 'Closed'}.`,
        });
        await load();
      } catch (err) {
        setNotice({ tone: 'error', text: err.message });
      }
    },
  });

  async function decide(incident, decision) {
    try {
      await dataApi.hospitalDecision(incident.id, {
        decision,
        revision: incident.revision,
      });
      setNotice({
        tone: decision === 'Accept' ? 'success' : 'warning',
        text:
          decision === 'Accept'
            ? `Accepted incoming arrival ${incident.id}.`
            : `Declined ${incident.id}. The reserved bed has been returned and dispatch will reroute.`,
      });
      await load();
    } catch (err) {
      setNotice({ tone: 'error', text: err.message });
    }
  }

  return (
    <AppShell lastSyncAt={lastSyncAt} onRefresh={load}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Hospital Desk</h1>
          <p className="text-sm text-slate-500">
            {hospital?.label || hospitalId || 'No hospital linked'} · Manage ER availability and respond to incoming arrivals.
          </p>
        </div>

        <Alert tone={notice.tone} message={notice.text} />

        {loading && !board ? (
          <LoadingState label="Connecting to hospital desk…" />
        ) : (
          <>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <StatCard
                label="Free ER Beds"
                value={hospital?.beds ?? '—'}
                hint={hospital?.updated ? `Updated ${formatTime(hospital.updated)} PKT` : 'Waiting for data'}
                tone="emerald"
              />
              <StatCard
                label="ER Status"
                value={hospital ? (hospital.er ? 'Open' : 'Closed') : '—'}
                hint="Accepting incoming ambulances"
                tone={hospital?.er ? 'emerald' : 'crimson'}
              />
              <StatCard label="Incoming Arrivals" value={incoming.length} hint="Active notices" tone="blue" />
            </div>

            <div className="grid gap-6 lg:grid-cols-3">
              <Card
                title="Incoming Arrivals"
                subtitle="Shows case ID, ETA, and urgency only (no personal details)"
                className="lg:col-span-2"
              >
                {incoming.length === 0 ? (
                  <EmptyState
                    title="No incoming ambulances"
                    description="Pre-arrival notifications will appear here automatically."
                  />
                ) : (
                  <div className="divide-y divide-[#E2E8F0]">
                    {incoming.map((inc) => (
                      <div key={inc.id} className="flex flex-wrap items-center justify-between gap-3 py-3.5">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-bold text-slate-900">{inc.id}</span>
                            <SeverityBadge level={inc.severity} />
                            <span className="text-xs text-slate-500">
                              Status: <b>{inc.decision || 'Pending'}</b>
                            </span>
                          </div>
                          <p className="text-xs text-slate-500">
                            ETA: {formatMinutes(inc.etaMinutes)}
                          </p>
                        </div>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => decide(inc, 'Accept')}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#059669] px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                          >
                            <CheckIcon className="h-4 w-4" />
                            Accept
                          </button>
                          <button
                            type="button"
                            onClick={() => decide(inc, 'Reject')}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#DC2626] px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
                          >
                            <XMarkIcon className="h-4 w-4" />
                            Decline &amp; Reroute
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Card>

              <Card title="ER Capacity" subtitle="Whole free beds (0–1,000)">
                <form onSubmit={form.handleSubmit} className="space-y-4" noValidate>
                  <div>
                    <label htmlFor="hosp-beds" className="block text-xs font-semibold text-slate-700">
                      Free Beds
                    </label>
                    <input
                      id="hosp-beds"
                      name="beds"
                      type="number"
                      min={0}
                      max={1000}
                      value={form.values.beds}
                      onChange={form.handleChange}
                      onBlur={form.handleBlur}
                      className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
                    />
                    {form.errors.beds && (
                      <p className="mt-1 text-xs font-medium text-[#DC2626]">{form.errors.beds}</p>
                    )}
                  </div>

                  <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      name="er"
                      checked={form.values.er}
                      onChange={form.handleChange}
                      className="h-4 w-4 accent-[#059669]"
                    />
                    Emergency Department Open
                  </label>

                  <div className="flex gap-2">
                    <button
                      type="submit"
                      className="flex-1 rounded-lg bg-[#1D4ED8] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#1E40AF]"
                    >
                      Save Capacity
                    </button>
                    <button
                      type="button"
                      onClick={load}
                      className="rounded-lg border border-[#E2E8F0] px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Reload
                    </button>
                  </div>
                </form>
              </Card>
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}
