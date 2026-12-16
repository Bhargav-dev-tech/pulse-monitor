import { useCallback, useEffect, useRef, useState } from 'react';
import { requestErrorMessage } from '../api/monitors.js';

const REFRESH_INTERVAL_MS = 15_000;
const REQUEST_TIMEOUT_MS = 10_000;

export function usePollingResource(load) {
  const [state, setState] = useState({
    data: null,
    error: null,
    refreshing: true,
    refreshedAt: null,
  });
  const active = useRef(null);

  const refresh = useCallback(
    async ({ replaceActive = false } = {}) => {
      if (active.current) {
        if (!replaceActive) return;
        active.current.abort();
      }
      const controller = new AbortController();
      active.current = controller;
      setState((previous) => ({ ...previous, refreshing: true }));

      try {
        const signal = AbortSignal.any([
          controller.signal,
          AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        ]);
        const data = await load(signal);
        if (!controller.signal.aborted) {
          setState({ data, error: null, refreshing: false, refreshedAt: new Date() });
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setState((previous) => ({
            ...previous,
            error: requestErrorMessage(error),
            refreshing: false,
          }));
        }
      } finally {
        if (active.current === controller) active.current = null;
        controller.abort();
      }
    },
    [load],
  );

  function updateData(update) {
    setState((previous) =>
      previous.data ? { ...previous, data: update(previous.data) } : previous,
    );
  }

  useEffect(() => {
    void refresh();
    const timer = setInterval(refresh, REFRESH_INTERVAL_MS);
    return () => {
      clearInterval(timer);
      active.current?.abort();
      active.current = null;
    };
  }, [refresh]);

  return { ...state, refresh, updateData };
}
