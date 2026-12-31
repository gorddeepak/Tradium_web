import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem } from "@/components/ui/dropdown-menu";
import { TableSearch, NoMatches } from "../components/FilterToolbar";
import { CopyButton } from "@/components/CopyButton";
import { ConfirmAction } from "../components/ConfirmAction";
import { DataError } from "@/features/dashboard/components/DataError";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { MetricReadout, PageHeader, SideBadge, StatusPill, InstrumentCell, TD, TD_R, TH, TH_ROW, fmtMoney, fmtDateTime, isToday } from "@/utils/tradiumUtils";
import { useOrders } from "@/features/dashboard/hooks/useOrders";
import { useFunds } from "@/features/dashboard/FundsContext";
import { usePagination } from "@/features/dashboard/hooks/usePagination";
import { FinancialRow, TableShell } from "@/features/dashboard/components/TableShell";
import { PageShell } from "@/features/dashboard/components/PageShell";
import { cancelOrder } from "@/services/api";
import { cn } from "@/utils/utils";
import PageInsight from "@/features/assistant/components/PageInsight";

const tabs = ["ALL", "OPEN", "EXECUTED", "CANCELLED", "REJECTED"];

/* Column config: numeric:true right-aligns the column. */
const columns = [
  { key: "instrument", label: "Instrument" },
  { key: "side", label: "Side" },
  { key: "type", label: "Type" },
  // MIS vs CNC matters, so show it
  { key: "product", label: "Product" },
  { key: "qty", label: "Qty", numeric: true },
  { key: "price", label: "Price", numeric: true },
  { key: "status", label: "Status" },
  { key: "id", label: "Order ID" },
  { key: "time", label: "Time", numeric: true },
  { key: "action", label: "Action", numeric: true },
];

export default function OrdersPage() {
  const { orders, loading, refresh: refreshOrders, error: ordersError } = useOrders();
  // funds feeds the blocked-margin sub and refreshes on cancel (refund)
  const { funds, refresh: refreshFunds, error: fundsError } = useFunds();
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState("ALL");
  // A Set of ids that are cancelling right now.
  const [cancellingIds, setCancellingIds] = useState(() => new Set());

  async function onCancel(order) {
    setCancellingIds((prev) => new Set(prev).add(order._id));
    try {
      await cancelOrder(order._id);
      toast.success(`Cancelled ${order.side.toLowerCase()} order for ${order.qty} ${order.symbol}`);
      await Promise.all([refreshOrders(), refreshFunds()]);
    } catch (err) {
      toast.error(err.message || "Failed to cancel order");
    } finally {
      setCancellingIds((prev) => {
        const next = new Set(prev);
        next.delete(order._id);
        return next;
      });
    }
  }

  const term = query.trim().toLowerCase();
  const matches = useMemo(() => term
    ? orders.filter(o => [o.symbol, o.name, o._id].some(value => value?.toLowerCase().includes(term)))
    : orders, [orders, term]);

  const rows = useMemo(
    () => matches.filter((o) => tab === "ALL" || o.status === tab),
    [matches, tab]
  );

  const counts = useMemo(() => {
    const c = { ALL: matches.length };
    for (const o of matches) c[o.status] = (c[o.status] ?? 0) + 1;
    return c;
  }, [matches]);

  const turnover = rows.reduce((s, o) => s + o.filled * o.price, 0);

  /* Filled value bought and sold today, executed orders only. */
  const { boughtToday, soldToday } = orders.reduce(
    (acc, o) => {
      if (o.status === "EXECUTED" && isToday(o.updatedAt)) {
        if (o.side === "BUY") acc.boughtToday += o.filled * o.price;
        else acc.soldToday += o.filled * o.price;
      }
      return acc;
    },
    { boughtToday: 0, soldToday: 0 }
  );

  // Turnover uses all matching rows, not just this page.
  const { page, setPage, totalPages, pageRows } = usePagination(rows);

  function selectStatus(status) {
    setTab(status);
    setPage(1);
  }

  if (ordersError || fundsError) return <DataError />;
  return (
    <PageShell loading={loading}>
      <PageHeader
        eyebrow="Order book"
        title="Orders"
        description="Track your simulated orders and manage open trades."
      >
        <div className="metric-strip">
          {/* Today's filled buy/sell values. */}
          <MetricReadout
            label="Bought today"
            value={fmtMoney(boughtToday)}
            sub={`Sold ${fmtMoney(soldToday)}`}
            hint="Filled value of today's executed orders, buys and sells. Open and partial orders excluded"
          />
          <MetricReadout
            label={term ? "Matching turnover" : "Executed turnover"}
            value={fmtMoney(turnover)}
            hint="Filled quantity × price across all orders matching the current filters"
          />
          <MetricReadout
            label="Working orders"
            value={String(orders.filter(o => o.status === "OPEN").length)}
            sub={funds?.blockedInOrders ? `${fmtMoney(funds.blockedInOrders, { decimals: 0 })} blocked` : undefined}
            hint="Open orders. A buy's estimated total is blocked from available funds until it fills or is cancelled"
          />
        </div>
      </PageHeader>

      <div className="mb-4 flex items-center justify-between gap-2">
        <TableSearch query={query} label="Symbol or order ID"
          onChange={value => { setQuery(value); setPage(1); }} />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" className="h-11 capitalize lg:hidden" aria-label={`Order status: ${tab.toLowerCase()}`}>
              {tab === "ALL" ? "Status" : tab.toLowerCase()} <ChevronDown />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            <DropdownMenuRadioGroup value={tab} onValueChange={selectStatus}>
              {tabs.map(t => (
                <DropdownMenuRadioItem key={t} value={t} className="min-h-11 capitalize">
                  {t.toLowerCase()} <span className="num ml-auto">{counts[t] ?? 0}</span>
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
        <div className="hidden gap-1 rounded-lg bg-secondary p-1 lg:flex">
          {tabs.map(t => (
            <button key={t} aria-pressed={t === tab} onClick={() => selectStatus(t)}
              className={cn("flex items-center gap-2 rounded-md px-3 py-2 text-xs font-semibold capitalize motion-safe:transition-colors",
                t === tab ? "bg-surface shadow-sm ring-1 ring-black/5" : "text-muted-foreground hover:text-foreground")}>
              {t.toLowerCase()} <span className="num opacity-60">{counts[t] ?? 0}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Orders aren't sortable, so the header is a plain row instead of SortableHead. */}
      <TableShell
        header={
          <tr className={TH_ROW}>
            {columns.map((c) => (
              <th
                key={c.key}
                className={cn(
                  TH,
                  c.numeric && "text-right"
                )}
              >
                {c.label}
              </th>
            ))}
          </tr>
        }
        rows={rows}
        empty={orders.length ? (
          <NoMatches onReset={() => { setQuery(""); selectStatus("ALL"); }} />
        ) : "No orders yet."}
        page={page}
        totalPages={totalPages}
        onPageChange={setPage}
      >
        {pageRows.map((o) => (
          <FinancialRow label={o.symbol} key={o._id} className="transition-colors hover:bg-surface-sunken">
            <td data-cell="title" className={TD}>
              <InstrumentCell symbol={o.symbol} name={o.name} />
            </td>
            <td data-label="Side" className={TD}>
              <SideBadge value={o.side} accent={o.side === "BUY"} />
            </td>
            <td data-cell="detail" data-label="Type" className={cn(TD, "font-sans text-xs uppercase tracking-wide text-muted-foreground")}>
              {o.type.toLowerCase()}
              {/* Show the trigger price for stop orders. */}
              {(o.type === "SL" || o.type === "SL-M") && o.triggerPrice > 0 && (
                <span className="num ml-1 normal-case text-muted-foreground/70">
                  · trig {fmtMoney(o.triggerPrice)}
                </span>
              )}
              {/* Badge for bracket exit legs. */}
              {o.isExit && (
                <span className="ml-1.5 rounded border border-border px-1 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Exit
                </span>
              )}
            </td>
            <td data-cell="detail" data-label="Product" className={cn(TD, "font-sans text-xs uppercase tracking-wide text-muted-foreground")}>
              {o.product.toLowerCase()}
            </td>
            <td data-label="Qty" className={TD_R}>
              {o.filled}
              <span className="text-muted-foreground"> / {o.qty}</span>
            </td>
            <td data-label="Price" className={TD_R}>
              {fmtMoney(o.price)}
              {/* SL has a limit price; MARKET types have none. */}
              {o.type === "SL" && <div className="font-sans text-xs text-muted-foreground">limit</div>}
              {(o.type === "MARKET" || o.type === "SL-M") && (
                <div className="font-sans text-xs text-muted-foreground">at market</div>
              )}
            </td>
            <td data-label="Status" className={TD}>
              <StatusPill status={o.status} />
            </td>
            <td data-cell="detail" data-label="Order ID" className={cn(TD, "text-xs text-muted-foreground")}>
              <span className="inline-flex items-center gap-1">
                <span title={o._id}>{o._id.slice(-8).toUpperCase()}</span>
                <CopyButton text={o._id} label={`Copy full order ID for ${o.symbol}`} />
              </span>
            </td>
            <td data-cell="detail" data-label="Time" className={cn(TD_R, "text-xs text-muted-foreground")}>
              {fmtDateTime(o.createdAt)}
            </td>
            {/* Cancel button only for open orders. */}
            <td data-cell="actions" className={TD_R}>
              {o.status === "OPEN" ? (
                <ConfirmAction
                  label="Cancel order"
                  description={`Cancel the open portion of your ${o.side.toLowerCase()} order for ${o.qty} shares of ${o.symbol}? Any completed fills will remain.`}
                  onConfirm={() => onCancel(o)}
                >
                  <button disabled={cancellingIds.has(o._id)}
                    className="rounded-md border border-border px-3 py-1 font-sans text-xs font-semibold text-negative hover:bg-negative/10">
                    {cancellingIds.has(o._id) ? "Cancelling..." : "Cancel"}
                  </button>
                </ConfirmAction>
              ) : (
                <span className="text-muted-foreground/40">—</span>
              )}
            </td>
          </FinancialRow>
        ))}
      </TableShell>
      <div className="animate-entry mt-6 [animation-delay:200ms]">
        <PageInsight
          page="orders"
          data={{
            totalOrders: orders.length,
            openOrders: counts.OPEN ?? 0,
            executedOrders: counts.EXECUTED ?? 0,
            cancelledOrders: counts.CANCELLED ?? 0,
            rejectedOrders: counts.REJECTED ?? 0,
            turnover,
          }}
        />
      </div>
    </PageShell>
  );
}
