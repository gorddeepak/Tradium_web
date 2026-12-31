import { ConfirmAction } from "../components/ConfirmAction";
import { DataError } from "@/features/dashboard/components/DataError";
import { Link } from "react-router-dom";
import { useMemo, useState } from "react";
import { MetricReadout, PageHeader, PnlValue, InstrumentCell, SideBadge, SortableHead, TD, TD_R, fmtMoney, positionPnl, rowFromPosition } from "@/utils/tradiumUtils";
import { usePositions } from "@/features/dashboard/hooks/usePositions";
import { useFunds } from "@/features/dashboard/FundsContext";
import { usePagination } from "@/features/dashboard/hooks/usePagination";
import { useSort } from "@/features/dashboard/hooks/useSort";
import { useTableRows } from "@/features/dashboard/hooks/useTableRows";
import { FinancialRow, TableShell } from "@/features/dashboard/components/TableShell";
import { FilterToolbar, NoMatches } from "@/features/dashboard/components/FilterToolbar";
import { PageShell } from "@/features/dashboard/components/PageShell";
import { ExitRulesDialog } from "@/features/dashboard/components/ExitRulesDialog";
import { Button } from "@/components/ui/button";
import { ROUTES } from "@/pages/routes/routes";
import { squareOffPosition } from "@/services/api";
import { toast } from "sonner";
import { cn } from "@/utils/utils";
import PageInsight from "@/features/assistant/components/PageInsight";

/* No Product or P&L % columns — the book is MIS-only. */
const columns = [
  { key: "symbol", label: "Instrument" },
  { key: "side", label: "Side" },
  { key: "qty", label: "Qty", numeric: true },
  { key: "entry", label: "Entry", numeric: true },
  { key: "ltp", label: "LTP", numeric: true },
  { key: "value", label: "Market value", numeric: true },
  { key: "pnl", label: "P&L", numeric: true },
];

/* No product tabs — every position is MIS. */
export default function PositionsPage() {
  const { positions, loading, refresh: refreshPositions, error: positionsError } = usePositions();
  // funds feeds the "Margin used" card and refreshes on square-off
  const { funds, refresh: refreshFunds, error: fundsError } = useFunds();
  const { sort, dir, toggle } = useSort("pnl");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  // the row whose SL/TP dialog is open (one shared dialog)
  const [rulesRow, setRulesRow] = useState(null);

  const enriched = useMemo(
    () => positions.map((p) => {
      const metrics = positionPnl(p);
      return { ...p, ...metrics, value: metrics.pnl == null ? null : p.qty * p.ltp };
    }),
    [positions]
  );

  const rows = useTableRows(enriched, { query, filter, sort, dir, pnlKey: "pnl", zeroIsGainer: true });

  const priced = enriched.filter((r) => r.pnl != null);
  const unpricedCount = enriched.length - priced.length;
  const net = priced.length || !unpricedCount ? priced.reduce((s, r) => s + r.pnl, 0) : null;
  const winners = priced.filter((r) => r.pnl >= 0).length;
  const exposure = net == null ? null : priced.reduce((s, r) => s + r.value, 0);
  /* Cash blocked at entry — what you PAID, not current value. */
  const marginUsed = funds?.misMargin ?? 0;

  // Keep portfolio totals stable while filtering the table.
  const { page, setPage, totalPages, pageRows } = usePagination(rows);

  if (positionsError || fundsError) return <DataError />;
  return (
    <PageShell loading={loading}>
      <PageHeader
        eyebrow="Live book"
        title="Positions"
        description="Everything currently exposed to the market, netted by product type."
      >
        <div className="metric-strip">
          <MetricReadout
            label="Net P&L"
            value={fmtMoney(net, { sign: true })}
            tone={net}
            sub={priced.length ? `${winners} of ${priced.length} priced legs in profit` : undefined}
            hint="Mark-to-market P&L of open MIS positions, measured from entry. Holdings are on the Holdings page"
          />
          {/* Same number as Holdings' "Current value", renamed to match. */}
          <MetricReadout
            label="Current value"
            value={fmtMoney(exposure)}
            sub={`${positions.length} open legs`}
            hint="Total notional at market — qty × LTP across all legs, both directions"
          />
          {/* Entry cost — the cash actually blocked. */}
          <MetricReadout
            label="Margin used"
            value={fmtMoney(marginUsed)}
            sub="cash blocked"
            hint="Entry cost of open positions, blocked from available funds until you square off. This demo charges full order value — real MIS margin is roughly a fifth of this"
          />
        </div>
      </PageHeader>

      {unpricedCount > 0 && (
        <p className="mb-4 text-sm text-muted-foreground">
          Partial valuation · {unpricedCount} unpriced legs excluded from current value and P&amp;L.
        </p>
      )}
      {/* Same toolbar as Holdings. */}
      <FilterToolbar query={query} filter={filter}
        onQueryChange={value => { setQuery(value); setPage(1); }}
        onFilterChange={value => { setFilter(value); setPage(1); }} />

      <TableShell
        header={<SortableHead columns={columns} sort={sort} dir={dir} onSort={toggle} />}
        rows={rows}
        empty={positions.length ? <NoMatches onReset={() => { setQuery(""); setFilter("all"); setPage(1); }} /> :
          <div className="flex flex-col items-center gap-3">
            <p>No open positions.</p>
            {/* The order ticket lives on the instrument page. */}
            <Button asChild size="sm" variant="outline" className="text-muted-foreground">
              <Link to={ROUTES.watchlist}>New intraday trade →</Link>
            </Button>
          </div>
        }
        page={page}
        totalPages={totalPages}
        onPageChange={setPage}
      >
        {pageRows.map((p) => (
          <FinancialRow label={p.symbol} key={`${p.symbol}-${p.product}-${p.side}`} className="group relative transition-colors hover:bg-surface-sunken">
            <td data-cell="title" className={cn("relative", TD)}>
              {p.pnl != null && (
                <span className={cn("absolute inset-y-0 left-0 w-[2px]", p.pnl >= 0 ? "bg-positive" : "bg-negative")} />
              )}
              <InstrumentCell symbol={p.symbol} name={p.name} />
            </td>
            <td data-label="Side" className={TD}>
              <SideBadge value={p.side} accent={p.side === "LONG"} />
            </td>
            <td data-label="Qty" className={TD_R}>{p.qty}</td>
            <td data-cell="detail" data-label="Entry" className={TD_R}>{fmtMoney(p.entry)}</td>
            <td data-cell="detail" data-label="LTP" className={TD_R} title={p.sourceTime ? `Quote as of ${new Date(p.sourceTime).toLocaleString("en-IN")}` : undefined}>{fmtMoney(p.ltp)}</td>
            <td data-cell="detail" data-label="Value" className={TD_R}>{fmtMoney(p.value)}</td>
            {/* PnlValue renders ₹ + % together (sign-flipped for shorts). */}
            <td data-label="P&L" className={TD_R}>
              <PnlValue value={p.pnl} pct={p.pnlPct} />
            </td>
            <td data-cell="actions" className={TD_R}>
              {/* MIS rows exit here; CNC rows exit on the instrument page. */}
              {p.product === "MIS" ? (
                <div className="flex items-center justify-end gap-2">
                  <Button
                    size="xs"
                    variant="outline"
                    onClick={() => setRulesRow(p)}
                    className="text-muted-foreground"
                  >
                    SL / TP
                  </Button>
                  <ConfirmAction
                    label="Square off"
                    description={`Close your ${p.side.toLowerCase()} position of ${p.qty} shares in ${p.symbol} at market price.`}
                    onConfirm={async () => {
                      try {
                        await squareOffPosition(p._id);
                        toast.success(`Squared off ${p.symbol}`);
                        await Promise.all([refreshPositions(), refreshFunds()]);
                      } catch (err) {
                        toast.error(err.message || "Failed to square off");
                      }
                    }}
                  >
                    <Button size="xs" variant="destructive">Square off</Button>
                  </ConfirmAction>
                </div>
              ) : (
                <Button asChild size="xs" variant="outline" className="text-muted-foreground">
                  <Link to={ROUTES.instrument(p.symbol)}>Exit</Link>
                </Button>
              )}
            </td>
          </FinancialRow>
        ))}
      </TableShell>
      <ExitRulesDialog
        open={rulesRow !== null}
        onOpenChange={(o) => !o && setRulesRow(null)}
        row={rulesRow ? rowFromPosition(rulesRow) : null}
        onDone={() => {
          refreshPositions();
        }}
      />
      <div className="animate-entry mt-6 [animation-delay:200ms]">
        <PageInsight
          page="positions"
          data={{
            netPnl: net,
            winners,
            exposure,
            unpricedCount,
            openLegs: positions.length,
            selectedProduct: "MIS",
            biggestMover: priced.length
              ? priced.reduce((a, b) => (Math.abs(b.pnl) > Math.abs(a.pnl) ? b : a))
              : null,
          }}
        />
      </div>
    </PageShell>
  );
}
