import { compareRows } from "../hooks/useSort";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup,
  DropdownMenuRadioItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { TableSearch } from "../components/FilterToolbar";
import { DataError } from "@/features/dashboard/components/DataError";
import { useEffect, useState } from "react";
import { NavLink, Outlet, useMatch, useNavigate } from "react-router-dom";
import { ArrowDownUp, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { MetricReadout, PageHeader, fmtMoney, fmtPct, toneClass, topMovers } from "@/utils/tradiumUtils";
import { useWatchlist } from "@/features/dashboard/hooks/useWatchlist";
import { useSparkHistory } from "@/features/dashboard/hooks/useSparkHistory";
import { useInstrumentSearch } from "@/features/dashboard/hooks/useInstrumentSearch";
import { lookupInstrument } from "@/services/api";
import { ROUTES } from "@/pages/routes/routes";
import { cn } from "@/utils/utils";
import PageInsight from "@/features/assistant/components/PageInsight";
import { Sparkline } from "@/components/ui/Sparkline";

const sortOptions = [
  { label: "Default" },
  { label: "Symbol A–Z", key: "symbol", dir: "asc" },
  { label: "Top gainers", key: "dayChangePct", dir: "desc" },
  { label: "Top losers", key: "dayChangePct", dir: "asc" },
  { label: "Highest price", key: "ltp", dir: "desc" },
  { label: "Lowest price", key: "ltp", dir: "asc" },
];

/* Watchlist rail + instrument detail via <Outlet />. PageInsight lives here
   (not in the pane) so its AI call fires once per visit, not per symbol click. */
export default function WatchlistPage() {
  const { watchlist, loading, add, remove, flashes, error: watchlistError } = useWatchlist();
  const [draft, setDraft] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const { results: suggestions, loading: searching, error: searchError } = useInstrumentSearch(draft);
  const [sort, setSort] = useState(sortOptions[0]);
  const ordered = sort.key
    ? [...watchlist].sort((a, b) => compareRows(a, b, sort.key, sort.dir))
    : watchlist;
  const sparkHistory = useSparkHistory(watchlist);

  /* The selected symbol lives in the child route, so match the nested pattern
     directly. */
  const match = useMatch(ROUTES.instrument(":symbol"));
  const selected = match?.params.symbol ?? null;
  const navigate = useNavigate();

  const advancing = watchlist.filter((w) => w.dayChangePct != null && w.dayChangePct >= 0).length;
  const declining = watchlist.filter((w) => w.dayChangePct < 0).length;
  const tracked = new Set(watchlist.map(w => w.symbol));
  const selectedTracked = tracked.has(selected);
  const symbolQuery = draft.trim().toUpperCase();

  /* Shared add lookup for the form and the prompt; returns whether it added. */
  async function addSymbol(symbol) {
    setSubmitting(true);
    try {
      const instrument = await lookupInstrument(symbol);
      await add({ symbol: instrument.symbol, name: instrument.name, exchange: instrument.exchange });
      toast.success(`${symbol} added to watchlist`);
      return true;
    } catch (error) {
      toast.error(error.message || `Could not add ${symbol}`);
      return false;
    } finally {
      setSubmitting(false);
    }
  }

  /* Picking an already-tracked suggestion opens it instead of erroring. */
  async function pickSuggestion(symbol) {
    if (submitting || !symbol) return;
    if (tracked.has(symbol)) {
      navigate(ROUTES.instrument(symbol));
    } else if (!(await addSymbol(symbol))) {
      return;
    }
    setDraft("");
  }

  async function handleRemove(id, symbol) {
    try {
      await remove(id);
      toast(`${symbol} removed from watchlist`);
    } catch {
      toast.error(`Could not remove ${symbol}. Try again.`);
    }
  }

  /* Auto-select the first symbol on a bare visit; the guard stops it firing
     before the list loads. */
  useEffect(() => {
    if (window.matchMedia("(min-width: 64rem)").matches && !loading && !selected && watchlist.length > 0) {
      navigate(ROUTES.instrument(watchlist[0].symbol), { replace: true });
    }
  }, [loading, selected, watchlist, navigate]);

  /* Block on the list fetch so the rail's counters don't flash zeroes. */
  if (watchlistError) return <DataError />;
  if (loading) {
    return (
      <main className="p-8">
        <div className="skeleton-shimmer mb-6 h-4 w-32 rounded-md" />
        <div className="skeleton-shimmer h-[600px] w-full rounded-xl" />
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 sm:py-8">
      <div className="grid gap-5 lg:grid-cols-[minmax(280px,24%)_minmax(0,1fr)]">
        <aside className={cn("min-w-0 space-y-4", selected && "hidden lg:block")}>
          <PageHeader
            eyebrow="Market monitor"
            title="Trade"
            description="Pick an instrument from your watchlist to chart it and place an order."
          />

          {/* This list's advancing/declining counts, above the rows they count. */}
          <div className="grid grid-cols-2 gap-6 rounded-xl border border-border bg-surface p-4 shadow-xs">
            <MetricReadout
              label="Advancing"
              value={String(advancing)}
              tone={1}
              sub={`of ${watchlist.length} tracked`}
              hint="Watchlist names up (or flat) since the previous close"
            />
            <MetricReadout
              label="Declining"
              value={String(declining)}
              tone={-1}
              hint="Watchlist names down since the previous close"
            />
          </div>

          <div className="overflow-hidden rounded-xl border border-border bg-surface shadow-xs">
            <div className="flex items-center justify-between gap-1 border-b border-border py-1.5 pl-3 pr-1">
              <h2 className="text-sm font-semibold">
                Watchlist <span className="num ml-1 text-xs font-normal text-muted-foreground">{watchlist.length}</span>
              </h2>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="sm" disabled={watchlist.length < 2}
                    aria-label={`Sort watchlist: ${sort.label}`}
                    className="h-10 gap-1 px-2 text-xs lg:h-8">
                    <ArrowDownUp className="size-3.5" /> {sort.key ? sort.label : "Sort"}
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-44">
                  <DropdownMenuRadioGroup value={sort.label}
                    onValueChange={label => setSort(sortOptions.find(option => option.label === label))}>
                    {sortOptions.map(({ label }) => (
                      <DropdownMenuRadioItem key={label} value={label} className="max-lg:min-h-11">
                        {label}
                      </DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
            <div>
              <form onSubmit={event => { event.preventDefault(); pickSuggestion(symbolQuery); }}
                className="flex items-center gap-2 border-b border-border p-2">
                <TableSearch query={draft} onChange={setDraft} label="Find symbol" />
                <Button type="submit" disabled={!symbolQuery || submitting} className="h-11 sm:h-9">
                  {submitting ? "Adding…" : tracked.has(symbolQuery) ? "Open" : "Add"}
                </Button>
              </form>

              {symbolQuery && (
                <div className="max-h-80 overflow-y-auto" aria-label="Stock suggestions">
                  {searching && (
                    <p className="px-3 py-4 text-center text-xs text-muted-foreground">
                      Searching...
                    </p>
                  )}
                  {!searching && suggestions.length === 0 && (
                    <p className="px-3 py-4 text-center text-xs text-muted-foreground">
                      {searchError ? "Search unavailable. Try again." : "No matching stocks."}
                    </p>
                  )}
                  {!searching &&
                    suggestions.map(s => {
                      const action = tracked.has(s.symbol) ? "Open" : "Add";
                      return (
                        <button key={s.symbol} type="button" disabled={submitting}
                          aria-label={`${action} ${s.symbol}`}
                          onClick={() => pickSuggestion(s.symbol)}
                          className="flex w-full items-center gap-2 border-b border-border px-3 py-2 text-left last:border-0 hover:bg-surface-sunken focus-visible:outline-offset-[-2px]">
                          <span className="min-w-0 flex-1">
                            <span className="block text-sm font-semibold">{s.symbol}</span>
                            <span className="block truncate text-xs text-muted-foreground">{s.name}</span>
                          </span>
                          <span className={cn("num text-xs", toneClass(s.changePct))}>{fmtPct(s.changePct)}</span>
                          <span className="w-9 text-right text-xs font-medium text-accent">{action}</span>
                        </button>
                      );
                    })}
                </div>
              )}
            </div>

            {/* Scroll, don't page — paging away from the selected symbol loses
                your place. 554px = ten rows. */}
            <div hidden={Boolean(symbolQuery)} className="lg:max-h-[554px] lg:overflow-y-auto">
              {ordered.map((w) => (
                /* NavLink and remove button are siblings — a <button> inside an <a>
                   is invalid. */
                <div key={w._id} className="group flex items-stretch border-b border-border last:border-b-0">
                  <NavLink
                    to={ROUTES.instrument(w.symbol)}
                    className={({ isActive }) =>
                      cn(
                        /* border-l-2 in both states so the text doesn't shift on click. */
                        "flex min-w-0 grow items-center justify-between gap-2 border-l-2 py-2.5 pl-3 pr-1 transition-colors",
                        isActive
                          ? "border-accent bg-accent/10"
                          : "border-transparent hover:bg-surface-sunken/60"
                      )
                    }
                  >
                    {/* grow absorbs spare width so prices line up on every row. */}
                    <span className="flex min-w-0 grow flex-col">
                      <span className="truncate text-[13px] font-semibold">{w.symbol}</span>
                      <span className="text-xs text-muted-foreground">{w.exchange}</span>
                    </span>
                    <Sparkline points={sparkHistory[w.symbol]} className="mx-1" />
                    {/* Fixed width so sparklines line up; the stamp key replays
                        the flash. */}
                    <span
                      key={flashes[w._id]?.stamp ?? "0"}
                      className={cn(
                        "flex min-w-[76px] shrink-0 flex-col items-end rounded",
                        flashes[w._id]?.dir === "up" && "price-flash-up",
                        flashes[w._id]?.dir === "down" && "price-flash-down"
                      )}
                    >
                      <span className="num text-[12px]">{fmtMoney(w.ltp)}</span>
                      <span className={cn("num text-xs", toneClass(w.dayChangePct))}>
                        {fmtPct(w.dayChangePct)}
                      </span>
                    </span>
                  </NavLink>
                  <button
                    onClick={() => handleRemove(w._id, w.symbol)}
                    aria-label={`Remove ${w.symbol}`}
                    className="grid w-10 shrink-0 place-items-center text-muted-foreground hover:text-negative"
                  >
                    <X className="size-3" />
                  </button>
                </div>
              ))}
              {watchlist.length === 0 && (
                <p className="px-3 py-10 text-center text-[12px] text-muted-foreground">
                  Your watchlist is empty. Add a symbol above.
                </p>
              )}
            </div>
          </div>

          {/* Sits under the rail, next to the rows it describes. */}
          <div className="animate-entry [animation-delay:250ms]">
            <PageInsight
              page="watchlist"
              data={{
                tracked: watchlist.length,
                advancing,
                declining,
                unavailableChangeCount: watchlist.filter((w) => w.dayChangePct == null).length,
                topMovers: topMovers(watchlist),
              }}
            />
          </div>
        </aside>

        <div className={cn("min-w-0", !selected && "hidden lg:block")}>
          <NavLink to={ROUTES.watchlist} className="mb-3 inline-flex min-h-10 items-center text-sm font-medium text-accent lg:hidden">← Watchlist</NavLink>
          {/* Shown when the URL selects a symbol not on this list. */}
          {selected && !selectedTracked && (
            <div className="animate-entry mb-4 flex w-fit flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-dashed border-border bg-surface px-3 py-2 text-[12px] [animation-delay:100ms]">
              <span className="text-muted-foreground">
                <span className="num font-semibold text-foreground">{selected}</span> isn&apos;t on your watchlist.
              </span>
              <button
                onClick={() => addSymbol(selected)}
                disabled={submitting}
                className="inline-flex items-center gap-1 rounded bg-foreground px-3 py-2 text-xs font-semibold text-background disabled:opacity-50"
              >
                <Plus className="size-3" /> Add to watchlist
              </button>
            </div>
          )}
          <Outlet />
        </div>
      </div>
    </main>
  );
}
