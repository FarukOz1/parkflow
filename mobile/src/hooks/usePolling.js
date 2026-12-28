import { useCallback, useEffect, useRef, useState } from 'react';

// Refreshes data every few seconds so status changes reach the app within the
// 5-second target (NFR1). Push notifications can replace this later.
/** @template T
 * @param {()=>Promise<T>} fetcher
 * @param {number} [intervalMs]
 * @param {unknown[]} [deps]
 */
export function usePolling(fetcher, intervalMs = 4000, deps = []) {
  const [data, setData] = useState(/** @type {T|null} */ (null));
  const [error, setError] = useState(/** @type {string|null} */ (null));
  const fetchRef = useRef(fetcher);
  useEffect(() => {
    fetchRef.current = fetcher;
  });

  const refresh = useCallback(async () => {
    try {
      setData(await fetchRef.current());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Bağlantı hatası');
    }
  }, []);

  useEffect(() => {
    refresh();
    const id = setInterval(refresh, intervalMs);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [intervalMs, refresh, ...deps]);

  return { data, error, refresh };
}
