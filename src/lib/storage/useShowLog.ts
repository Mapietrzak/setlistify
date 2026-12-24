import { useSyncExternalStore } from 'react';
import { getLog, subscribeToLog } from './showLog';

export function useShowLog() {
  return useSyncExternalStore(subscribeToLog, getLog);
}
