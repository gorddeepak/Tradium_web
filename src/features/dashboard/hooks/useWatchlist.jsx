import { useEffect, useMemo, useRef, useState } from "react";
import { getWatchlist, addToWatchlist, removeFromWatchlist } from "@/services/api";
import { useApiData } from "./useApiData";
import { useLiveQuotes } from "../quotes/QuoteContext";
import { mergeQuoteRows } from "../quotes/quoteMerge";

/* Poll the watchlist while the market is open; the backend refreshes ltp
   every minute. */
const POLL_MS = 30000;

// A row that moved gets a fresh stamp so a second move in the same direction
// replays the flash animation instead of being ignored.
function flashFor(previousPrice, price) {
  if (
    previousPrice === undefined ||
    price === undefined ||
    price === previousPrice
  ) {
    return null;
  }
  return { dir: price > previousPrice ? "up" : "down", stamp: Date.now() };
}

export function useWatchlist() {
  const { data: items, setData: setItems, loading, error } = useApiData(
    getWatchlist, [], POLL_MS
  );
  // id -> { dir, stamp } for rows whose ltp moved, so the rail can flash them
  const [flashes, setFlashes] = useState({});
  const prevPrices = useRef({});
  const live = useLiveQuotes(items.map((item) => item.symbol));
  const watchlist = useMemo(() => mergeQuoteRows(items, Object.values(live)), [items, live]);

  useEffect(() => {
    const changed = {};
    for (const item of watchlist) {
      const flash = flashFor(prevPrices.current[item._id], item.ltp);
      if (flash) changed[item._id] = flash;
    }
    prevPrices.current = Object.fromEntries(watchlist.map((item) => [item._id, item.ltp]));
    if (Object.keys(changed).length > 0) setFlashes(changed);
  }, [watchlist]);

  async function add(item) {
    const created = await addToWatchlist(item);
    setItems((list) => [...list, created]);
  }

  async function remove(id) {
    await removeFromWatchlist(id);
    setItems((list) => list.filter((item) => item._id !== id));
  }

  return { watchlist, loading, error, add, remove, flashes };
}
