import { DataError } from "@/features/dashboard/components/DataError";
import { Link, useNavigate } from "react-router-dom";
import { useMemo, useState } from "react";
import {
  TD, TD_R, InstrumentCell, MetricReadout, PageHeader, SortableHead,
  fmtLargeNumber, fmtMoney, fmtPct, fmtVolume, toneClass, topMovers,
} from "@/utils/tradiumUtils";
import { useMarketOverview } from "@/features/dashboard/hooks/useMarketOverview";
import { usePagination } from "@/features/dashboard/hooks/usePagination";
import { useSort } from "@/features/dashboard/hooks/useSort";
import { useTableRows } from "@/features/dashboard/hooks/useTableRows";
import { FinancialRow, TableShell } from "@/features/dashboard/components/TableShell";
import { FilterToolbar, NoMatches } from "@/features/dashboard/components/FilterToolbar";
import { PageShell } from "@/features/dashboard/components/PageShell";
import { SectorHeatmap } from "@/features/dashboard/components/SectorHeatmap";
import { Button } from "@/components/ui/button";
import { ROUTES } from "@/pages/routes/routes";
import { cn } from "@/utils/utils";
import PageInsight from "@/features/assistant/components/PageInsight";

const columns = [
  { key: "symbol", label: "Instrument" },
  { key: "ltp", label: "LTP", numeric: true },
  { key: "dayChangePct", label: "Day change", numeric: true },
  { key: "volume", label: "Volume", numeric: true },
  { key: "marketCap", label: "Mkt cap", numeric: true },
];

/* A quote-less instrument is shown as unavailable, never as a zero price. */
function hasPrice(v) {
  return typeof v === "number" && Number.isFinite(v) && v > 0;
}

/* Index levels are points, not money — so no ₹ symbol. */
function fmtLevel(v) {
  if (!hasPrice(v)) return "—";
  return v.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// Matches SectorHeatmap's tile readout: every NIFTY 50 constituent is north of
// ₹0.97 lakh crore, so lakh crore is the unit that reads naturally.
const fmtCap = fmtLargeNumber;

export default function MarketsPage() {
  const { indices, stocks, asOf, loading, error: marketoverviewError } = useMarketOverview();
  const navigate = useNavigate();
  const { sort, dir, toggle } = useSort("marketCap");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");

  /* Breadth over the whole 50, not the filtered set. Instruments without a
     price are left out rather than counted as unchanged. */
  const priced = useMemo(() => stocks.filter((s) => hasPrice(s.ltp)), [stocks]);

  const breadth = useMemo(() => {
    let up = 0;
    let down = 0;
    for (const s of priced) {
      if (s.dayChangePct > 0) up += 1;
      else if (s.dayChangePct < 0) down += 1;
    }
    return { up, down, flat: priced.length - up - down };
  }, [priced]);

  const rows = useTableRows(stocks, { query, filter, sort, dir, pnlKey: "dayChangePct", zeroIsGainer: false });

  const { page, setPage, totalPages, pageRows } = usePagination(rows);

  /* The heatmap click opens the instrument route — the chart and order form
     are what you want next. */
  function openSymbol(symbol) {
    navigate(ROUTES.instrument(symbol));
  }

  if (marketoverviewError) return <DataError />;
  return (
    <PageShell loading={loading}>
      <PageHeader
        title="Markets"
        description={
          asOf
            ? `NIFTY 50 · Snapshot ${new Date(asOf).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}`
            : stocks.length || indices.length
              ? "NIFTY 50 constituents. Prices are temporarily unavailable."
              : "Live NIFTY 50 constituents. Awaiting the first market sync."
        }
      >
        {/* Three indices plus breadth, in the same four-up grid the other pages
            use for their headline metrics. */}
        <div className="metric-strip">
          {indices.map((i) => (
            <MetricReadout
              key={i.symbol}
              label={i.name}
              value={fmtLevel(i.ltp)}
              tone={hasPrice(i.ltp) ? i.dayChange : undefined}
              sub={hasPrice(i.ltp) ? fmtPct(i.dayChangePct) : "Unavailable"}
            />
          ))}
          <MetricReadout
            label="Breadth"
            /* Green advances, red declines — the convention every trading
               terminal uses, so the number reads without a label. */
            value={
              priced.length ? (
                <>
                  <span className="text-positive">{breadth.up} ↑</span>
                  <span className="text-muted-foreground"> / </span>
                  <span className="text-negative">{breadth.down} ↓</span>
                  <span className="mt-2 flex h-1 overflow-hidden rounded-full bg-secondary" aria-hidden="true">
                    <span className="bg-positive" style={{ width: breadth.up / priced.length * 100 + "%" }} />
                    <span className="bg-negative" style={{ width: breadth.down / priced.length * 100 + "%" }} />
                  </span>
                </>
              ) : (
                "—"
              )
            }
            /* NIFTY's own move gives the breadth number context. indices[0] is NIFTY 50. */
            sub={
              indices.length && hasPrice(indices[0].ltp)
                ? `NIFTY 50 ${fmtPct(indices[0].dayChangePct)}${breadth.flat > 0 ? ` · ${breadth.flat} unchanged` : ""}`
                : priced.length
                  ? `${priced.length} priced`
                  : undefined
            }
            hint="NIFTY 50 constituents advancing vs declining today, regardless of the filter above"
          />
        </div>
      </PageHeader>

      {/* Same three filter pills as Holdings; no "most active" — the Volume
          column already sorts. */}
      <FilterToolbar query={query} filter={filter}
        onQueryChange={value => { setQuery(value); setPage(1); }}
        onFilterChange={value => { setFilter(value); setPage(1); }} />

      <TableShell
        header={<SortableHead columns={columns} sort={sort} dir={dir} onSort={toggle} />}
        rows={rows}
        empty={stocks.length === 0 ? "Awaiting the first market sync." : <NoMatches onReset={() => { setQuery(""); setFilter("all"); setPage(1); }} />}
        page={page}
        totalPages={totalPages}
        onPageChange={setPage}
      >
        {pageRows.map((s) => (
          <FinancialRow label={s.symbol} key={s.symbol} className="group transition-colors hover:bg-surface-sunken">
            <td data-cell="title" className={TD}>
              <InstrumentCell symbol={s.symbol} name={s.name} />
            </td>
            <td data-label="LTP" className={TD_R}>
              {hasPrice(s.ltp) ? fmtMoney(s.ltp) : <span className="text-muted-foreground">Unavailable</span>}
            </td>
            <td data-label="Change" className={cn(TD_R, hasPrice(s.ltp) ? toneClass(s.dayChangePct) : "text-muted-foreground")}>
              {hasPrice(s.ltp)
                ? <>{fmtMoney(s.dayChange, { sign: true })} ({fmtPct(s.dayChangePct)})</>
                : "—"}
            </td>
            <td data-cell="detail" data-label="Volume" className={TD_R}>{s.volume == null ? "—" : fmtVolume(s.volume)}</td>
            <td data-cell="detail" data-label="Market cap" className={TD_R}>{s.marketCap > 0 ? fmtCap(s.marketCap) : "—"}</td>
            <td data-cell="actions" className={TD_R}>
              <Button asChild size="xs" variant="contrast">
                <Link to={ROUTES.instrument(s.symbol)}>Trade</Link>
              </Button>
            </td>
          </FinancialRow>
        ))}
      </TableShell>

      {/* items-start stops the shorter insight card stretching to the heatmap's height. */}
      <div className="animate-entry mt-6 grid grid-cols-1 items-start gap-6 [animation-delay:200ms] lg:grid-cols-3">
        <div className="lg:col-span-2" data-capture="sector-heatmap">
          {/* The heatmap always sees the full index, not the filtered rows. */}
          <SectorHeatmap
            stocks={stocks}
            onSelectSymbol={openSymbol}
            emptyMessage={
              stocks.length
                ? "Market caps are unavailable, so the heatmap cannot be sized."
                : "Awaiting first market sync."
            }
          />
        </div>
        <PageInsight
          page="markets"
          data={{
            advancing: breadth.up,
            declining: breadth.down,
            indices: indices
              .filter((i) => hasPrice(i.ltp))
              .map((i) => ({
                name: i.name,
                level: i.ltp,
                dayChangePct: i.dayChangePct,
              })),
            topMovers: topMovers(priced),
          }}
        />
      </div>
    </PageShell>
  );
}
