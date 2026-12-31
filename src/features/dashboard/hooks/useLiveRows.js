import { useMemo } from "react";
import { useApiData } from "./useApiData";
import { useLiveQuotes } from "../quotes/QuoteContext";
import { mergeQuoteRows } from "../quotes/quoteMerge";

const EMPTY = [];

// Refresh the book once a minute and overlay live prices between snapshots.
export function useLiveRows(fetcher) {
  const { data: snapshot, ...state } = useApiData(fetcher, [], 60000);
  const rows = snapshot ?? EMPTY;
  const live = useLiveQuotes(rows.map(row => row.symbol));
  const data = useMemo(() => mergeQuoteRows(rows, Object.values(live)), [rows, live]);
  return { data, ...state };
}
