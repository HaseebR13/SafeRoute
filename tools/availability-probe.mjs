import http from 'node:http';
import { performance } from 'node:perf_hooks';
import { setTimeout as delay } from 'node:timers/promises';

// A round succeeds only when all three public entry points answer as expected.
const checks = [
  ['/health', body => {
    const value = JSON.parse(body);
    return value.status === 'ok' && value.application === 'SafeRoute';
  }],
  ['/api', body => {
    const value = JSON.parse(body);
    return value.project === 'SafeRoute' && value.version === '1.0';
  }],
  ['/', body => body.includes('<title>SafeRoute') && body.includes('src="/console.js"')],
];

function request(base, route, accepts, timeoutMs) {
  return new Promise(resolve => {
    const started = performance.now();
    const finish = (status, error) => {
      clearTimeout(deadline);
      resolve({ route, status, elapsedMs: Math.round(performance.now() - started), error });
    };
    const req = http.get(new URL(route, base), response => {
      let body = '';
      response.setEncoding('utf8');
      response.on('data', chunk => {
        body += chunk;
        if (body.length > 65536) req.destroy(new Error('Response exceeds 64 KiB'));
      });
      response.on('error', error => finish(response.statusCode, error.message));
      response.on('end', () => {
        try {
          const ok = response.statusCode === 200 && accepts(body);
          finish(response.statusCode, ok ? null : 'Unexpected status or content');
        } catch {
          finish(response.statusCode, 'Invalid response content');
        }
      });
    });
    const deadline = setTimeout(() => req.destroy(new Error('Probe timed out')), timeoutMs);
    req.on('error', error => finish(null, error.code || error.message));
  });
}

export async function observe(base, count = 13, intervalMs = 5000) {
  const url = new URL(base);
  if (url.protocol !== 'http:' || !['localhost','127.0.0.1','[::1]'].includes(url.hostname)
      || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('Provide the HTTP origin of your local SafeRoute instance.');
  }
  if (!Number.isSafeInteger(count) || count < 1 || !Number.isSafeInteger(intervalMs) || intervalMs < 1) {
    throw new Error('Round count and interval in milliseconds must be positive integers.');
  }
  const started = performance.now();
  const rounds = [];
  const timeoutMs = 2000;
  for (let i = 0; i < count; i++) {
    // A slow round must never overlap or trigger a burst of catch-up probes.
    const roundStarted = performance.now();
    const at = new Date().toISOString();
    const endpoints = await Promise.all(checks.map(([route, accepts]) => request(url, route, accepts, timeoutMs)));
    rounds.push({ at, passed: endpoints.every(result => result.error === null), endpoints });
    if (i + 1 < count) await delay(Math.max(0, intervalMs - (performance.now() - roundStarted)));
  }
  const passed = rounds.filter(round => round.passed).length;
  return { origin: url.origin, timeoutMs, intervalMs, windowMs: Math.round(performance.now() - started),
    passed, total: count, availabilityPercent: Number((100 * passed / count).toFixed(3)), rounds };
}
