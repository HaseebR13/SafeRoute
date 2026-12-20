import { useEffect, useRef } from 'react';
import { POLL_INTERVAL_MS } from '../config/env.js';

/**
 * Lightweight polling hook for live cross-tab synchronization.
 * - Runs immediately when enabled, then every `intervalMs` (default 4s).
 * - Pauses automatically when the browser tab is hidden.
 * - Prevents overlapping requests.
 */
export function usePolling(callback, { enabled = true, intervalMs = POLL_INTERVAL_MS } = {}) {
  const savedFn = useRef(callback);
  const runningRef = useRef(false);

  useEffect(() => {
    savedFn.current = callback;
  }, [callback]);

  useEffect(() => {
    if (!enabled) return undefined;

    let cancelled = false;
    async function tick() {
      if (cancelled || runningRef.current || document.visibilityState !== 'visible') return;
      runningRef.current = true;
      try {
        await savedFn.current();
      } finally {
        runningRef.current = false;
      }
    }

    tick();
    const id = setInterval(tick, intervalMs);
    const onVisible = () => {
      if (document.visibilityState === 'visible') tick();
    };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      cancelled = true;
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [enabled, intervalMs]);
}
