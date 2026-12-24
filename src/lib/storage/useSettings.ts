import { useSyncExternalStore } from 'react';
import { getSettings, subscribeToSettings } from './settings';

export function useSettings() {
  return useSyncExternalStore(subscribeToSettings, getSettings);
}
