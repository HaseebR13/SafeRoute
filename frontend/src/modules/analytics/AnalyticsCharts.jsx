import React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

const TOOLTIP_STYLE = {
  borderRadius: '0.5rem',
  border: '1px solid #E2E8F0',
  backgroundColor: '#FFFFFF',
  fontSize: '12px',
  boxShadow: '0 4px 12px rgba(15, 23, 42, 0.08)',
};

export function MlComparisonCharts({ metrics }) {
  if (!metrics?.baseline && !metrics?.forest) return null;
  const chartData = [
    metrics.baseline
      ? { name: 'Baseline (Hist. Avg)', mae: metrics.baseline.mae, rmse: metrics.baseline.rmse, r2: metrics.baseline.r2 }
      : null,
    metrics.forest
      ? { name: 'Random Forest', mae: metrics.forest.mae, rmse: metrics.forest.rmse, r2: metrics.forest.r2 }
      : null,
  ].filter(Boolean);

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3">
        <p className="mb-2 text-xs font-semibold text-slate-700">
          Prediction Error — MAE &amp; RMSE (lower is better)
        </p>
        <div className="h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
              <XAxis dataKey="name" tick={{ fill: '#475569', fontSize: 11 }} axisLine={{ stroke: '#CBD5E1' }} tickLine={false} />
              <YAxis unit=" km/h" tick={{ fill: '#64748B', fontSize: 11 }} axisLine={false} tickLine={false} width={68} />
              <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(val) => [`${Number(val).toFixed(2)} km/h`]} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Bar dataKey="mae" name="MAE" fill="#1D4ED8" radius={[4, 4, 0, 0]} maxBarSize={48} />
              <Bar dataKey="rmse" name="RMSE" fill="#D97706" radius={[4, 4, 0, 0]} maxBarSize={48} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3">
        <p className="mb-2 text-xs font-semibold text-slate-700">
          Model Fit — R² Score (higher is better)
        </p>
        <div className="h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
              <XAxis dataKey="name" tick={{ fill: '#475569', fontSize: 11 }} axisLine={{ stroke: '#CBD5E1' }} tickLine={false} />
              <YAxis domain={[0, 1]} tick={{ fill: '#64748B', fontSize: 11 }} axisLine={false} tickLine={false} width={44} />
              <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(val) => [Number(val).toFixed(3), 'R² Score']} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Bar dataKey="r2" name="R² Score" fill="#059669" radius={[4, 4, 0, 0]} maxBarSize={64} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}

export function CnScenarioCharts({ scenarios = [] }) {
  if (scenarios.length === 0) return null;

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3">
        <p className="mb-2 text-xs font-semibold text-slate-700">
          End-to-End Delay — Mean vs. P95 (ms)
        </p>
        <div className="h-52 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={scenarios} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
              <XAxis dataKey="code" tick={{ fill: '#475569', fontSize: 11 }} axisLine={{ stroke: '#CBD5E1' }} tickLine={false} />
              <YAxis unit=" ms" tick={{ fill: '#64748B', fontSize: 11 }} axisLine={false} tickLine={false} width={58} />
              <Tooltip
                contentStyle={TOOLTIP_STYLE}
                labelFormatter={(code) => scenarios.find((s) => s.code === code)?.name || code}
                formatter={(val, name) => [`${val} ms`, name]}
              />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Bar dataKey="meanMs" name="Mean Delay" fill="#1D4ED8" radius={[4, 4, 0, 0]} maxBarSize={32} />
              <Bar dataKey="p95Ms" name="P95 Delay" fill="#D97706" radius={[4, 4, 0, 0]} maxBarSize={32} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3">
        <p className="mb-2 text-xs font-semibold text-slate-700">
          Packet Loss (%) by Failure Scenario
        </p>
        <div className="h-44 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={scenarios} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
              <XAxis dataKey="code" tick={{ fill: '#475569', fontSize: 11 }} axisLine={{ stroke: '#CBD5E1' }} tickLine={false} />
              <YAxis unit="%" tick={{ fill: '#64748B', fontSize: 11 }} axisLine={false} tickLine={false} width={44} />
              <Tooltip
                contentStyle={TOOLTIP_STYLE}
                labelFormatter={(code) => scenarios.find((s) => s.code === code)?.name || code}
                formatter={(val, _name, item) => [
                  `${val}%${item?.payload?.recoveryMs ? ` (Recovery: ${item.payload.recoveryMs} ms)` : ''}`,
                  'Packet Loss',
                ]}
              />
              <Legend
                wrapperStyle={{ fontSize: 11 }}
                payload={[
                  { value: 'Nominal (≤2%)', type: 'square', color: '#059669' },
                  { value: 'Elevated (2–4%)', type: 'square', color: '#D97706' },
                  { value: 'Critical (>4%)', type: 'square', color: '#DC2626' },
                ]}
              />
              <Bar dataKey="lossPct" name="Packet Loss (%)" radius={[4, 4, 0, 0]} maxBarSize={44}>
                {scenarios.map((s) => (
                  <Cell
                    key={s.code || s.name}
                    fill={
                      s.lossPct > 4
                        ? '#DC2626'
                        : s.lossPct > 2
                          ? '#D97706'
                          : '#059669'
                    }
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}

export function BenchmarkCharts({ results = [] }) {
  if (results.length === 0) return null;

  return (
    <div className="h-56 w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={results} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
          <XAxis dataKey="algorithm" tick={{ fill: '#475569', fontSize: 11 }} axisLine={{ stroke: '#CBD5E1' }} tickLine={false} />
          <YAxis tick={{ fill: '#64748B', fontSize: 11 }} axisLine={false} tickLine={false} width={52} />
          <Tooltip contentStyle={TOOLTIP_STYLE} />
          <Legend wrapperStyle={{ fontSize: 11 }} />
          <Bar dataKey="nodes" name="Nodes Expanded" fill="#1D4ED8" radius={[4, 4, 0, 0]} maxBarSize={48} />
          <Bar dataKey="medianMs" name="Median Time (ms)" fill="#059669" radius={[4, 4, 0, 0]} maxBarSize={48} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
