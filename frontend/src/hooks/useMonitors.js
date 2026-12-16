import { fetchMonitors } from '../api/monitors.js';
import { usePollingResource } from './usePollingResource.js';

export function useMonitors() {
  const { data: monitors, refresh, updateData, ...state } = usePollingResource(fetchMonitors);

  function syncAfterWrite(updateList) {
    if (updateList) updateData(updateList);
    void refresh({ replaceActive: true });
  }

  return { ...state, monitors, refresh, syncAfterWrite };
}
