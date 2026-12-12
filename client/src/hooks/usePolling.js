import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Runs `load` now and every `intervalMs`, exposing { data, error, loading, reload }.
 * Background refreshes keep showing the last good data instead of flashing a
 * spinner, and results from a stale request never overwrite newer ones.
 */
export function usePolling(load, intervalMs = 15000) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const latestRequest = useRef(0);

  const reload = useCallback(async () => {
    const requestId = ++latestRequest.current;
    try {
      const result = await load();
      if (requestId !== latestRequest.current) return;
      setData(result);
      setError(null);
    } catch (err) {
      if (requestId !== latestRequest.current) return;
      setError(err);
    } finally {
      if (requestId === latestRequest.current) setLoading(false);
    }
  }, [load]);

  useEffect(() => {
    // Fetching from the API is synchronising with an external system, which is
    // what effects are for; state is only set after the request resolves.
    // oxlint-disable-next-line react/set-state-in-effect
    reload();
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') reload();
    }, intervalMs);
    return () => clearInterval(timer);
  }, [reload, intervalMs]);

  return { data, error, loading, reload };
}
