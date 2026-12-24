import { useCallback, useEffect, useState } from 'react';
import { errorMessage } from '../../lib/errors';
import type { Show } from '../../lib/setlistfm/parse';
import type { Night } from '../../lib/storage/showLog';
import { useShowLog } from '../../lib/storage/useShowLog';
import { loadShow } from '../../lib/tracker/filled';

interface Loaded {
  shows: ReadonlyMap<string, Show>;
  errors: ReadonlyMap<string, string>;
}

const NOTHING: Loaded = { shows: new Map(), errors: new Map() };

/** Load the setlists for some nights, one at a time to stay within setlist.fm's limit. */
export function useShows(nights: Night[]) {
  const idList = nights.flatMap((night) => [night.id, ...night.others]).join();
  const { sets } = useShowLog();
  // Compared as text, since the log's objects are new after every change, even an unrelated one.
  const filled = JSON.stringify(idList.split(',').map((id) => sets[id]));
  const [loaded, setLoaded] = useState(NOTHING);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    async function load() {
      for (const id of idList.split(',').filter(Boolean)) {
        if (!active) return;
        try {
          const show = await loadShow(id);
          if (active) setLoaded(({ shows, errors }) => ({ shows: new Map(shows).set(id, show), errors }));
        } catch (reason) {
          const message = errorMessage(reason);
          if (active) setLoaded(({ shows, errors }) => ({ shows, errors: new Map(errors).set(id, message) }));
        }
      }
    }
    setLoaded(({ shows }) => ({ shows, errors: new Map() }));
    void load();
    return () => {
      active = false;
    };
  }, [idList, filled, attempt]);

  const ids = idList.split(',').filter(Boolean);
  const done = ids.filter((id) => loaded.shows.has(id) || loaded.errors.has(id)).length;
  const retry = useCallback(() => setAttempt((count) => count + 1), []);
  return { ...loaded, done, total: ids.length, loading: done < ids.length, retry };
}
