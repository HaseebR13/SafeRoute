import React from 'react';
import {
  ExclamationTriangleIcon,
  InformationCircleIcon,
  InboxIcon,
} from '@heroicons/react/24/outline';
import { STATE_LABELS } from '../config/constants.js';

export function BrandLogo({ inverted = false, compact = false }) {
  return (
    <div className="flex items-center gap-2.5 select-none">
      <div
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg font-extrabold text-sm shadow-sm ${
          inverted ? 'bg-white text-[#1D4ED8]' : 'bg-[#1D4ED8] text-white'
        }`}
        aria-hidden="true"
      >
        SR
      </div>
      {!compact && (
        <div className="min-w-0 leading-tight">
          <div className={`truncate text-lg font-bold tracking-tight ${inverted ? 'text-white' : 'text-slate-900'}`}>
            SafeRoute
          </div>
          <div className={`truncate text-[11px] font-medium ${inverted ? 'text-blue-100' : 'text-slate-500'}`}>
            Lahore Dispatch
          </div>
        </div>
      )}
    </div>
  );
}

export function SeverityBadge({ level }) {
  const num = Number(level) || 1;
  const styles =
    num >= 4
      ? 'bg-[#DC2626]/10 text-[#DC2626] border-[#DC2626]/25'
      : num === 3
        ? 'bg-[#D97706]/10 text-[#B45309] border-[#D97706]/25'
        : 'bg-slate-100 text-slate-700 border-slate-200';
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${styles}`}>
      P{num}
    </span>
  );
}

export function StateBadge({ state }) {
  const toneMap = {
    Registered: 'bg-[#D97706]/10 text-[#B45309] border-[#D97706]/25',
    Assigned: 'bg-[#1D4ED8]/10 text-[#1D4ED8] border-[#1D4ED8]/25',
    EnRoute: 'bg-[#1D4ED8]/10 text-[#1D4ED8] border-[#1D4ED8]/25',
    AtScene: 'bg-[#1D4ED8]/10 text-[#1D4ED8] border-[#1D4ED8]/25',
    Transporting: 'bg-[#059669]/10 text-[#059669] border-[#059669]/25',
    HospitalArrived: 'bg-[#059669]/10 text-[#059669] border-[#059669]/25',
    Reselect: 'bg-[#DC2626]/10 text-[#DC2626] border-[#DC2626]/25',
    Closed: 'bg-[#059669]/10 text-[#059669] border-[#059669]/25',
    Cancelled: 'bg-slate-100 text-slate-600 border-slate-200',
  };
  const cls = toneMap[state] || 'bg-slate-100 text-slate-700 border-slate-200';
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${cls}`}>
      <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
      {STATE_LABELS[state] || state}
    </span>
  );
}

export function Card({ title, subtitle, action, children, className = '' }) {
  return (
    <section className={`rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] shadow-xs ${className}`}>
      {(title || action) && (
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] px-5 py-3.5">
          <div>
            {title && <h2 className="text-sm font-semibold text-slate-900">{title}</h2>}
            {subtitle && <p className="text-xs text-slate-500">{subtitle}</p>}
          </div>
          {action}
        </header>
      )}
      <div className="p-5">{children}</div>
    </section>
  );
}

export function StatCard({ label, value, hint, tone = 'blue' }) {
  const accent = {
    blue: 'text-[#1D4ED8] bg-[#1D4ED8]/10',
    crimson: 'text-[#DC2626] bg-[#DC2626]/10',
    amber: 'text-[#D97706] bg-[#D97706]/10',
    emerald: 'text-[#059669] bg-[#059669]/10',
  }[tone];

  return (
    <div className="rounded-xl border border-[#E2E8F0] bg-white p-4 shadow-xs">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-slate-500">{label}</span>
        <span className={`h-2.5 w-2.5 rounded-full ${accent}`} aria-hidden="true" />
      </div>
      <div className="mt-2 text-2xl font-bold tracking-tight text-slate-900">{value}</div>
      {hint && <div className="mt-1 text-xs text-slate-500">{hint}</div>}
    </div>
  );
}

export function Alert({ tone = 'error', message }) {
  if (!message) return null;
  const styles =
    tone === 'warning'
      ? 'border-[#D97706]/30 bg-[#D97706]/10 text-[#92400E]'
      : tone === 'info'
        ? 'border-[#1D4ED8]/25 bg-[#1D4ED8]/10 text-[#1E3A8A]'
        : tone === 'success'
          ? 'border-[#059669]/25 bg-[#059669]/10 text-[#065F46]'
          : 'border-[#DC2626]/25 bg-[#DC2626]/10 text-[#991B1B]';
  const Icon = tone === 'info' ? InformationCircleIcon : ExclamationTriangleIcon;
  return (
    <div role="alert" className={`flex items-start gap-2 rounded-lg border px-3.5 py-2.5 text-sm ${styles}`}>
      <Icon className="mt-0.5 h-4 w-4 shrink-0" />
      <span>{message}</span>
    </div>
  );
}

export function EmptyState({ title, description }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-[#E2E8F0] bg-[#F8FAFC] px-6 py-10 text-center">
      <InboxIcon className="h-8 w-8 text-slate-400" />
      <p className="mt-2 text-sm font-semibold text-slate-700">{title}</p>
      {description && <p className="mt-1 max-w-sm text-xs text-slate-500">{description}</p>}
    </div>
  );
}

export function LoadingState({ label = 'Loading…' }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2.5 rounded-xl border border-[#E2E8F0] bg-white px-6 py-12 text-center">
      <div className="h-7 w-7 animate-spin rounded-full border-2 border-[#1D4ED8] border-t-transparent" />
      <p className="text-xs font-medium text-slate-600">{label}</p>
    </div>
  );
}
