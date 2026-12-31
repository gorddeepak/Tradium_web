import { useEffect, useState } from "react";
import { searchInstruments } from "@/services/api";

// Ignore responses for an earlier query when the user keeps typing.
export function useInstrumentSearch(query, enabled = true) {
  const [response, setResponse] = useState(null);
  const term = enabled ? query.trim() : "";

  useEffect(() => {
    if (!term) return;
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const results = await searchInstruments(term);
        if (active) setResponse({ term, results });
      } catch {
        if (active) setResponse({ term, results: [], error: true });
      }
    }, 300);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [term]);

  if (term && response?.term === term) return response;
  return { results: [], loading: Boolean(term) };
}
