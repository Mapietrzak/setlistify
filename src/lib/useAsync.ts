import { useCallback, useEffect, useState } from 'react';
import { errorMessage } from './errors';

interface AsyncState<T> {
  key: string;
  data?: T;
  error?: string;
}

/** Load data for a key. Changing the key loads again and ignores answers for the old one. */
export function useAsync<T>(key: string, load: () => Promise<T>) {
  const [state, setState] = useState<AsyncState<T>>({ key: '' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setState({ key });
    load().then(
      (data) => active && setState({ key, data }),
      (reason: unknown) => active && setState({ key, error: errorMessage(reason) }),
    );
    return () => {
      active = false;
    };
    // `load` is a new function on every render. The key says when its inputs change.
  }, [key, attempt]);

  const retry = useCallback(() => setAttempt((count) => count + 1), []);
  const current: AsyncState<T> = state.key === key ? state : { key };
  return { data: current.data, error: current.error, retry };
}
