import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchMonitors } from '../api/monitors.js';

const REFRESH_INTERVAL_MS = 15_000;
const REQUEST_TIMEOUT_MS = 10_000;

export function useMonitors() {
  const [state, setState] = useState({
    monitors: null,
    error: null,
    refreshing: true,
    refreshedAt: null,
  });
  const active = useRef(null);

  const refresh = useCallback(async () => {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setState((previous) => ({ ...previous, refreshing: true }));

    try {
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(REQUEST_TIMEOUT_MS)]);
      const monitors = await fetchMonitors(signal);
      if (!controller.signal.aborted) {
        setState({ monitors, error: null, refreshing: false, refreshedAt: new Date() });
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        const message =
          error.name === 'TimeoutError'
            ? 'The Pulse API took too long to respond.'
            : error instanceof TypeError
              ? 'Could not reach the Pulse API.'
              : error.message;
        setState((previous) => ({ ...previous, error: message, refreshing: false }));
      }
    } finally {
      if (active.current === controller) active.current = null;
    }
  }, []);

  useEffect(() => {
    void refresh();
    const timer = setInterval(refresh, REFRESH_INTERVAL_MS);
    return () => {
      clearInterval(timer);
      active.current?.abort();
      active.current = null;
    };
  }, [refresh]);

  return { ...state, refresh };
}
