import { useCallback, useEffect, useRef, useState } from "react";
import { isMarketOpen } from "@/services/marketStatus";

/* Shared fetch-state machine. fetcher must be stable; manual refresh() keeps
   the current data on screen instead of flashing the skeleton. */
export function useApiData(fetcher, initial = null, pollIntervalMs) {
  const [data, setData] = useState(initial);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const requests = useRef({ latest: 0 });

  const refresh = useCallback(async () => {
    const request = ++requests.current.latest;
    try {
      const result = await fetcher();
      if (request === requests.current.latest) {
        setData(result);
        setError(null);
      }
    } catch (err) {
      if (request === requests.current.latest) setError(err);
    } finally {
      if (request === requests.current.latest) setLoading(false);
    }
  }, [fetcher]);

  useEffect(() => {
    setLoading(true);
    refresh();
    const requestState = requests.current;
    const timer = pollIntervalMs && setInterval(() => {
      if (isMarketOpen() && document.visibilityState !== "hidden") refresh();
    }, pollIntervalMs);
    return () => {
      requestState.latest++;
      clearInterval(timer);
    };
  }, [refresh, pollIntervalMs]);

  return { data, setData, loading, error, refresh };
}
