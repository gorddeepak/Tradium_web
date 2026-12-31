import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { History, SearchIcon, ArrowUpRight } from "lucide-react";

import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Spinner } from "@/components/ui/spinner";
import { fmtMoney, fmtPct, toneClass } from "@/utils/tradiumUtils";
import { useInstrumentSearch } from "@/features/dashboard/hooks/useInstrumentSearch";
import { ROUTES } from "@/pages/routes/routes";

/* Search pages locally and debounce stock queries. */
export function GlobalSearch({ pages, open, onOpenChange }) {
  const [query, setQuery] = useState("");
  const { results, loading, error } = useInstrumentSearch(query, open);
  const navigate = useNavigate();
  const [recent, setRecent] = useState([]);
  const term = query.trim().toLowerCase();
  const destinations = pages.filter(page => page.label.toLowerCase().startsWith(term));

  // Toggle the search palette with Ctrl+K.
  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        onOpenChange?.(!open);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onOpenChange]);

  const goToSymbol = (symbol) => {
    setRecent(previous => [symbol, ...previous.filter(item => item !== symbol)].slice(0, 4));
    onOpenChange?.(false);
    setQuery("");
    navigate(ROUTES.instrument(symbol));
  };

  return (
    <>
      <button
        onClick={() => onOpenChange?.(true)}
        aria-label="Search stocks"
        className="flex items-center gap-2 h-11 rounded-lg px-2 xl:h-9 xl:border xl:border-border xl:bg-background xl:px-3 text-[13px] text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
      >
        <SearchIcon size={18} />
        <span className="hidden xl:inline">Search</span>
        <kbd className="hidden rounded border border-border bg-background px-1 font-sans text-[10px] font-semibold xl:inline">
          Ctrl K
        </kbd>
      </button>

      <CommandDialog className="top-[12dvh] max-h-[76dvh] sm:top-[20dvh]" open={open} onOpenChange={onOpenChange} title="Search stocks" description="Search for stocks or jump to a page">
        <Command shouldFilter={false}>
          <CommandInput
            placeholder="Search stocks or pages…"
            value={query}
            onValueChange={setQuery}
          />
          <CommandList className="max-h-[min(32rem,60dvh)]">
            {loading && query.trim() && (
              <div className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground">
                <Spinner className="size-4" />
                Searching...
              </div>
            )}
            {!loading && query.trim() && results.length === 0 && !destinations.length && (
              <CommandEmpty>{error ? "Search unavailable. Try again." : "No matching stocks, indices or pages."}</CommandEmpty>
            )}
            {!term && recent.length > 0 && (
              <CommandGroup heading="Recent stocks">
                {recent.map(symbol => (
                  <CommandItem key={symbol} value={"recent-" + symbol} onSelect={() => goToSymbol(symbol)}>
                    <History /> {symbol}
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
            {destinations.length > 0 && (
              <CommandGroup heading="Go to">
                {destinations.map(({ label, to }) => (
                  <CommandItem key={to} value={to} className="min-h-10" onSelect={() => {
                    setQuery("");
                    onOpenChange(false);
                    navigate(to);
                  }}>
                    <ArrowUpRight /> {label}
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
            {results.length > 0 && query.trim() && (
              <CommandGroup heading="Stocks & Indices">
                {results.map((r) => (
                  <CommandItem className="min-h-11 [&>svg:last-child]:hidden"
                    key={r.symbol}
                    value={r.symbol}
                    onSelect={() => goToSymbol(r.symbol)}
                  >
                    <SearchIcon className="opacity-50" />
                    <span className="font-medium">{r.symbol}</span>
                    <span className="hidden min-w-0 truncate sm:inline text-muted-foreground">{r.name}</span>
                    <span className="ml-auto shrink-0 num text-xs text-muted-foreground">
                      {typeof r.price === "number" ? fmtMoney(r.price) : "Unavailable"}
                    </span>
                    {typeof r.changePct === "number" && (
                      <span className={`num text-xs ${toneClass(r.changePct)}`}>
                        {fmtPct(r.changePct)}
                      </span>
                    )}
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </CommandDialog>
    </>
  );
}

export default GlobalSearch;
