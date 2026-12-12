import { getMarketOverview } from "@/services/api";
import { useApiData } from "./useApiData";
import { useLiveQuotes } from "../quotes/QuoteContext";
import { mergeQuoteRows } from "../quotes/quoteMerge";

/* REST refreshes the snapshot while the market is open. Live quotes overlay
   those rows in between polls. */
export function useMarketOverview() {
  const { data, loading, error } = useApiData(getMarketOverview, null, 60000);

  const overview = data || {};
  const indices = overview.indices || [];
  const stocks = overview.stocks || [];

  const live = useLiveQuotes([...indices, ...stocks].map((row) => row.symbol));
  const updates = Object.values(live);

  return {
    indices: mergeQuoteRows(indices, updates),
    stocks: mergeQuoteRows(stocks, updates),
    asOf: overview.asOf ?? null,
    loading,
    error,
  };
}
