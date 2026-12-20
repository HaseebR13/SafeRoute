import React, { useCallback, useEffect, useState } from 'react';
import { AppShell } from '../app-shell/index.js';
import { Card, EmptyState, LoadingState, StatCard, dataApi } from '../../shared/index.js';
import { TCPIP_LAYERS } from './tcpipLayers.js';
import { BenchmarkCharts, CnScenarioCharts, MlComparisonCharts } from './AnalyticsCharts.jsx';

export function AnalyticsPage() {
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [seriesName, setSeriesName] = useState('');
  const [firstIdx, setFirstIdx] = useState(0);
  const [lastIdx, setLastIdx] = useState(10);
  const [intervalResult, setIntervalResult] = useState(null);
  const [benchSize, setBenchSize] = useState(100);
  const [benchmark, setBenchmark] = useState(null);
  const [selectedLayer, setSelectedLayer] = useState(0);

  const loadAnalytics = useCallback(async () => {
    try {
      const data = await dataApi.getAnalytics();
      setAnalytics(data);
      const firstSeries = data?.series?.[0];
      if (firstSeries && !seriesName) {
        setSeriesName(firstSeries.name);
        setLastIdx(Math.max(0, Math.min(23, firstSeries.count - 1)));
      }
    } catch {
      // Offline banner displayed by AppShell.
    } finally {
      setLoading(false);
    }
  }, [seriesName]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  const runIntervalQuery = async () => {
    if (!seriesName) return;
    try {
      const res = await dataApi.queryInterval(
        seriesName,
        Math.min(firstIdx, lastIdx),
        Math.max(firstIdx, lastIdx),
      );
      setIntervalResult(res);
    } catch {
      setIntervalResult(null);
    }
  };

  const runBenchmark = async () => {
    try {
      setBenchmark(await dataApi.getBenchmark(benchSize));
    } catch {
      setBenchmark(null);
    }
  };

  const evaluation = analytics?.evaluation;
  const scenarios = analytics?.network?.scenarios || [];
  const seriesList = analytics?.series || [];

  return (
    <AppShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Analytics, Routing Benchmarks &amp; Networks
          </h1>
          <p className="text-sm text-slate-500">
            Academic evaluation view: Dijkstra vs. A* benchmarks, Segment Tree traffic interval queries,
            Baseline vs. Random Forest ML metrics, and S1–S4 network simulation.
          </p>
        </div>

        {loading && !analytics ? (
          <LoadingState label="Waiting for analytics data from backend…" />
        ) : (
          <>
            {/* 1. Segment Tree Traffic Interval Query */}
            <Card
              title="Segment Tree · Traffic Speed Interval Query"
              subtitle="Query inclusive observation ranges directly from the C# routing core"
            >
              {seriesList.length === 0 ? (
                <EmptyState
                  title="No traffic observation series loaded"
                  description="Connect to the SafeRoute API to run Segment Tree interval queries."
                />
              ) : (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-end gap-3 text-xs">
                    <label className="block">
                      <span className="font-semibold text-slate-700">Series</span>
                      <select
                        value={seriesName}
                        onChange={(e) => setSeriesName(e.target.value)}
                        className="mt-1 block rounded-lg border border-[#E2E8F0] bg-white px-3 py-2"
                      >
                        {seriesList.map((s) => (
                          <option key={s.name} value={s.name}>
                            {s.name} ({s.count} points)
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block">
                      <span className="font-semibold text-slate-700">First Index</span>
                      <input
                        type="number"
                        min={0}
                        value={firstIdx}
                        onChange={(e) => setFirstIdx(Number(e.target.value))}
                        className="mt-1 block w-24 rounded-lg border border-[#E2E8F0] px-3 py-2"
                      />
                    </label>
                    <label className="block">
                      <span className="font-semibold text-slate-700">Last Index</span>
                      <input
                        type="number"
                        min={0}
                        value={lastIdx}
                        onChange={(e) => setLastIdx(Number(e.target.value))}
                        className="mt-1 block w-24 rounded-lg border border-[#E2E8F0] px-3 py-2"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={runIntervalQuery}
                      className="rounded-lg bg-[#1D4ED8] px-4 py-2 font-semibold text-white hover:bg-[#1E40AF]"
                    >
                      Run Query
                    </button>
                  </div>

                  {intervalResult && (
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                      <StatCard label="Average Speed" value={`${intervalResult.averageKph.toFixed(1)} km/h`} tone="blue" />
                      <StatCard label="Samples" value={intervalResult.samples} tone="emerald" />
                      <StatCard label="Range" value={`${intervalResult.first} – ${intervalResult.last}`} tone="amber" />
                      <StatCard label="Source" value={intervalResult.source || 'Live'} tone="blue" />
                    </div>
                  )}
                </div>
              )}
            </Card>

            {/* 2. Algorithm Benchmark: Dijkstra vs A* */}
            <Card
              title="Algorithm Comparison · Dijkstra vs. A* (Haversine)"
              subtitle="Runs generated-graph timing benchmarks via GET /api/analytics/benchmark"
              action={
                <div className="flex items-center gap-2 text-xs">
                  <input
                    type="number"
                    aria-label="Graph size"
                    min={10}
                    max={2000}
                    value={benchSize}
                    onChange={(e) => setBenchSize(Number(e.target.value))}
                    className="w-24 rounded-lg border border-[#E2E8F0] px-2.5 py-1.5"
                  />
                  <button
                    type="button"
                    onClick={runBenchmark}
                    className="rounded-lg bg-[#1D4ED8] px-3 py-1.5 font-semibold text-white hover:bg-[#1E40AF]"
                  >
                    Run Benchmark
                  </button>
                </div>
              }
            >
              {!benchmark ? (
                <EmptyState
                  title="No benchmark run yet"
                  description="Choose a graph size and click Run Benchmark to compare Dijkstra and A*."
                />
              ) : (
                <div className="space-y-4">
                  <BenchmarkCharts results={benchmark.results || []} />
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#E2E8F0] text-slate-500">
                          <th className="py-2 pr-3 font-semibold">Algorithm</th>
                          <th className="py-2 px-3 font-semibold">Nodes Expanded</th>
                          <th className="py-2 px-3 font-semibold">Travel Time (min)</th>
                          <th className="py-2 px-3 font-semibold">Median (ms)</th>
                          <th className="py-2 pl-3 font-semibold">P95 (ms)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2E8F0]">
                        {(benchmark.results || []).map((r) => (
                          <tr key={r.algorithm}>
                            <td className="py-2.5 pr-3 font-semibold text-slate-900">{r.algorithm}</td>
                            <td className="py-2.5 px-3">{r.nodes}</td>
                            <td className="py-2.5 px-3">{Number(r.minutes).toFixed(2)}</td>
                            <td className="py-2.5 px-3">{Number(r.medianMs).toFixed(3)}</td>
                            <td className="py-2.5 pl-3">{Number(r.p95Ms).toFixed(3)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </Card>

            {/* 3. ML Traffic Model Evaluation */}
            <Card
              title="ML Traffic Prediction Evaluation (IDS)"
              subtitle={
                evaluation
                  ? `${evaluation.split || 'Hold-out'} · Train: ${evaluation.train} · Test: ${evaluation.test} (${evaluation.source || ''})`
                  : 'Baseline (Historical Average) vs. Random Forest'
              }
            >
              {!evaluation?.metrics ? (
                <EmptyState
                  title="No model metrics loaded"
                  description="Connect to the SafeRoute API to inspect MAE, RMSE, and R² scores."
                />
              ) : (
                <div className="space-y-5">
                  <MlComparisonCharts metrics={evaluation.metrics} />
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#E2E8F0] text-slate-500">
                          <th className="py-2 pr-3 font-semibold">Model</th>
                          <th className="py-2 px-3 font-semibold">MAE (km/h)</th>
                          <th className="py-2 px-3 font-semibold">RMSE (km/h)</th>
                          <th className="py-2 pl-3 font-semibold">R² Score</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2E8F0]">
                        {['baseline', 'forest'].map((key) => {
                          const m = evaluation.metrics[key];
                          if (!m) return null;
                          return (
                            <tr key={key}>
                              <td className="py-2.5 pr-3 font-semibold text-slate-900">
                                {key === 'baseline' ? 'Historical Average (Baseline)' : 'Random Forest'}
                              </td>
                              <td className="py-2.5 px-3">{Number(m.mae).toFixed(2)}</td>
                              <td className="py-2.5 px-3">{Number(m.rmse).toFixed(2)}</td>
                              <td className="py-2.5 pl-3 font-semibold text-[#059669]">
                                {Number(m.r2).toFixed(3)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </Card>

            {/* 4. CN S1–S4 & 5-Layer TCP/IP */}
            <div className="grid gap-6 lg:grid-cols-2">
              <Card
                title="CN Discrete-Event Simulator (S1–S4)"
                subtitle={analytics?.network?.source || 'Mean & P95 delay, packet loss, and recovery time'}
              >
                {scenarios.length === 0 ? (
                  <EmptyState
                    title="No network simulation results loaded"
                    description="Connect to the SafeRoute API to inspect S1–S4 measurements."
                  />
                ) : (
                  <CnScenarioCharts scenarios={scenarios} />
                )}
              </Card>

              <Card
                title="5-Layer TCP/IP Protocol Walkthrough"
                subtitle="Select any layer to inspect a SafeRoute dispatch message"
              >
                <div className="space-y-2">
                  {TCPIP_LAYERS.map((item, idx) => (
                    <button
                      key={item.layer}
                      type="button"
                      onClick={() => setSelectedLayer(idx)}
                      className={`flex w-full items-center justify-between rounded-lg border px-3.5 py-2.5 text-left text-xs transition ${
                        selectedLayer === idx
                          ? 'border-[#1D4ED8] bg-[#1D4ED8]/10 text-[#1D4ED8]'
                          : 'border-[#E2E8F0] bg-[#F8FAFC] text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <span className="font-bold">{item.layer}</span>
                      <span className="text-[11px] opacity-80">{item.protocol}</span>
                    </button>
                  ))}
                  <div className="mt-3 rounded-lg border border-[#E2E8F0] bg-slate-900 p-3.5 font-mono text-[11px] text-slate-100">
                    <div className="text-blue-300">{TCPIP_LAYERS[selectedLayer].header}</div>
                    <div className="mt-1.5 text-emerald-300">{TCPIP_LAYERS[selectedLayer].payload}</div>
                  </div>
                </div>
              </Card>
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}
