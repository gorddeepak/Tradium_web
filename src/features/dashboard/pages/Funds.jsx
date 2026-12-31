import { DataError } from "@/features/dashboard/components/DataError";
import { accountSummary } from "@/utils/account";
import { usePositions } from "@/features/dashboard/hooks/usePositions";
import { useState } from "react";
import { toast } from "sonner";
import { CheckIcon } from "lucide-react";
import { MetricReadout, PageHeader, SectionHeading, StatusPill, Sunken, TD, TD_R, TH, TH_ROW, FIELD_LABEL, fmtMoney, fmtDate, toneClass, portfolioSummary } from "@/utils/tradiumUtils";
import { useFunds } from "@/features/dashboard/FundsContext";
import { useHoldings } from "@/features/dashboard/hooks/useHoldings";
import { useTransactions } from "@/features/dashboard/hooks/useTransactions";
import { usePagination } from "@/features/dashboard/hooks/usePagination";
import { FinancialRow, TableShell } from "@/features/dashboard/components/TableShell";
import { createTransaction } from "@/services/api";
import { cn } from "@/utils/utils";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";

const METHOD = "Paper cash";

export default function FundsPage() {
  const { funds, setFunds, loading: fundsLoading, refresh: refreshFunds, error: fundsError } = useFunds();
  const { transactions, setTransactions, loading: txnLoading, error: transactionsError } = useTransactions();
  const { positions, loading: positionsLoading, error: positionsError } = usePositions();
  const { holdings, loading: holdingsLoading, error: holdingsError } = useHoldings();
  const [mode, setMode] = useState("DEPOSIT");
  const [requestId, setRequestId] = useState(null);
  const [amount, setAmount] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [dialogPhase, setDialogPhase] = useState("review");
  // the amount actually transacted, kept for the success screen after the input clears
  const [completedAmount, setCompletedAmount] = useState(0);

  /* Must run before the early return below — hooks run every render. */
  const { page, setPage, totalPages, pageRows } = usePagination(transactions);

  if ((fundsError && !funds) || holdingsError || positionsError || transactionsError) return <DataError />;
  if (fundsLoading || txnLoading || holdingsLoading || positionsLoading) {
    return (
      <main className="p-8">
        <div className="skeleton-shimmer mb-6 h-4 w-24 rounded-md" />
        <div className="skeleton-shimmer h-48 w-full rounded-xl" />
      </main>
    );
  }

  const available = funds?.available ?? 0;
  const usedMargin = funds?.usedMargin ?? 0;
  const total = available + usedMargin;
  const utilisation = total ? (usedMargin / total) * 100 : 0;
  const portfolio = portfolioSummary(holdings);
  const { netWorth, unpricedCount } = accountSummary(portfolio, positions, funds);
  const value = Number(amount);
  const validAmount = /^\d+(?:\.\d{0,2})?$/.test(amount) && value > 0 && value < 1e16;
  const signedAmount = mode === "DEPOSIT" ? value : -value;
  const availableAfter = validAmount || !amount ? available + signedAmount : null;

  function submit(e) {
    e.preventDefault();
    if (!validAmount) {
      toast.error("Enter a positive amount with up to two decimal places");
      return;
    }
    if (mode === "WITHDRAWAL" && value > available) {
      toast.error("Amount exceeds available balance");
      return;
    }
    setRequestId(crypto.randomUUID());
    setDialogPhase("review");
    setConfirmOpen(true);
  }

  async function confirmTransaction() {
    setSubmitting(true);
    try {
      const result = await createTransaction({
        requestId,
        kind: mode,
        amount: value,
        method: METHOD,
      });
      setTransactions((t) => [result.transaction, ...t]);
      setFunds((previous) => ({ ...previous, ...result.funds }));
      refreshFunds();
      setCompletedAmount(Math.abs(result.transaction.amount));
      setAmount("");
      setDialogPhase("success");
      toast.success(`${mode === "DEPOSIT" ? "Deposit" : "Withdrawal"} of ${fmtMoney(value)} completed`);
      // let the user see the tick, then close
      setTimeout(() => {
        setConfirmOpen(false);
        setSubmitting(false);
      }, 1600);
    } catch (err) {
      toast.error(err.message || "Transaction failed");
      setSubmitting(false);
    }
  }

  return (
    <main className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 sm:py-8">
      {fundsError && <p role="alert">Balance refresh failed. Showing the last confirmed balance.</p>}
      <PageHeader
        eyebrow="Treasury"
        title="Funds"
        description="Manage virtual funds and review your margin usage."
      >
        <div className="metric-strip">
          <MetricReadout
            label="Available balance"
            value={fmtMoney(available)}
            hint="Cash free to trade right now — total balance minus margin blocked by open positions and orders"
          />
          <MetricReadout
            label="Used margin"
            value={fmtMoney(usedMargin)}
            hint="Cash blocked by open MIS positions. Released when they are squared off"
          />
          <MetricReadout
            label="Total balance"
            value={fmtMoney(total)}
            hint="All money in the funds account: available + blocked"
          />
          {/* Realized P&L is all-time, not today's number. */}
          <MetricReadout
            label="Realized P&L"
            value={`${(funds?.realizedPnl ?? 0) >= 0 ? "+" : ""}${fmtMoney(funds?.realizedPnl ?? 0)}`}
            tone={funds?.realizedPnl ?? 0}
            sub="all-time, settled trades"
            hint="Sum of every closed trade's settlement — sells and square-offs. Unrealized holdings P&L is on the Holdings page"
          />
        </div>
      </PageHeader>

      <div className="grid grid-cols-12 gap-5">
        <div className="col-span-12 space-y-5 lg:col-span-8">
          <Sunken className="animate-entry [animation-delay:100ms]">
            <SectionHeading
              title="Margin utilisation"
              action={<span className="num text-xs text-muted-foreground">{utilisation.toFixed(1)}% deployed</span>}
            />
            <div className="h-2 w-full overflow-hidden rounded-full bg-secondary">
              <div className="h-full bg-accent" style={{ width: `${utilisation}%` }} />
            </div>
            <div className="mt-6 grid gap-4 sm:grid-cols-3 border-t border-border pt-6">
              <div>
                <p className="text-xs uppercase tracking-wider text-muted-foreground">Blocked in open orders</p>
                <p className="num mt-1 text-lg">{fmtMoney(funds?.blockedInOrders ?? 0)}</p>
              </div>
              <div>
                <p className="text-xs uppercase tracking-wider text-muted-foreground">MIS margin at risk</p>
                <p className="num mt-1 text-lg">{fmtMoney(funds?.misMargin ?? 0)}</p>
              </div>
              <div>
                <p className="text-xs uppercase tracking-wider text-muted-foreground">Settlement cycle</p>
                <p className="num mt-1 text-lg">T+1</p>
              </div>
            </div>
            {/* Net worth = cash + stocks, shown in plain sight. */}
            <p className="num mt-6 border-t border-border pt-4 text-xs text-muted-foreground">
              {unpricedCount ? "Partial net worth" : "Net worth"} {fmtMoney(netWorth)} · includes open intraday P&L
            </p>
          </Sunken>

          <section className="animate-entry [animation-delay:200ms]">
            <h2 className="font-display mb-4 text-lg font-semibold tracking-tight">Transaction history</h2>
            {/* Not sortable, so the header is a plain row instead of SortableHead. */}
            <TableShell
              header={
                <tr className={TH_ROW}>
                  {["Type", "Method", "Date", "Amount", "Status"].map((h, i) => (
                    <th key={h} className={cn(TH, i === 3 && "text-right")}>
                      {h}
                    </th>
                  ))}
                </tr>
              }
              rows={transactions}
              empty="No transactions yet."
              page={page}
              totalPages={totalPages}
              onPageChange={setPage}
            >
              {pageRows.map((t) => (
                <FinancialRow label={t.kind} key={t._id} className="transition-colors hover:bg-surface-sunken">
                  <td data-label="Type" className={cn(TD, "font-sans text-xs uppercase tracking-wide")}>{t.kind.toLowerCase()}</td>
                  <td data-cell="detail" data-label="Method" className={cn(TD, "font-sans text-[13px] text-muted-foreground")}>{t.method}</td>
                  <td data-cell="detail" data-label="Date" className={cn(TD, "text-[12px] text-muted-foreground")}>
                    {fmtDate(t.createdAt)}
                  </td>
                  <td data-label="Amount" className={cn(TD_R, toneClass(t.amount))}>{fmtMoney(t.amount, { sign: true })}</td>
                  <td data-label="Status" className={TD}><StatusPill status={t.status} /></td>
                </FinancialRow>
              ))}
            </TableShell>
          </section>
        </div>

        <div className="order-first col-span-12 lg:order-last lg:col-span-4">
          <Sunken className="animate-entry lg:sticky top-20 [animation-delay:300ms]">
            <div className="mb-5 flex gap-1 rounded-lg bg-secondary p-1">
              {["DEPOSIT", "WITHDRAWAL"].map((m) => (
                <button
                  key={m}
                  aria-pressed={mode === m}
                  onClick={() => setMode(m)}
                  className={cn(
                    "flex-1 rounded-md px-3 py-1.5 text-[12px] font-semibold capitalize transition-all",
                    m === mode ? "bg-surface shadow-sm ring-1 ring-black/5" : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {m === "DEPOSIT" ? "Add funds" : "Withdraw"}
                </button>
              ))}
            </div>

            <form onSubmit={submit} className="space-y-4">
              <div>
                <label htmlFor="amount" className={FIELD_LABEL}>
                  Amount
                </label>
                <div className="flex items-center rounded-md border border-input focus-within:ring-2 focus-within:ring-accent bg-surface-sunken px-3">
                  <span className="num text-sm text-muted-foreground">₹</span>
                  <input
                    id="amount"
                    inputMode="decimal"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="0.00"
                    className="num min-w-0 w-full bg-transparent px-2 py-2.5 text-sm outline-none"
                  />
                </div>
              </div>

              <div className="flex gap-2">
                {[5000, 25000, 50000].map((v) => (
                  <button key={v} type="button" onClick={() => setAmount(String(v))} className="num flex-1 rounded border border-border py-1.5 text-xs text-muted-foreground transition-colors hover:border-accent/40 hover:text-accent">
                    {fmtMoney(v, { decimals: 0 })}
                  </button>
                ))}
              </div>

              <div className="space-y-2 border-t border-border pt-4 text-[12px]">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Available after</span>
                  <span className="num">{fmtMoney(availableAfter)}</span>
                </div>
              </div>

              <button
                type="submit"
                className="w-full rounded-lg bg-accent py-3 text-[13px] font-semibold text-accent-foreground transition-transform active:scale-[0.99]"
              >
                {mode === "DEPOSIT" ? "Add virtual funds" : "Review withdrawal"}
              </button>
            </form>
          </Sunken>

          <Dialog open={confirmOpen} onOpenChange={(open) => !submitting && setConfirmOpen(open)}>
            <DialogContent
              showCloseButton={!submitting}
              onInteractOutside={(e) => submitting && e.preventDefault()}
            >
              {dialogPhase === "success" ? (
                <div className="flex flex-col items-center gap-3 py-6 text-center">
                  <div className="bg-emerald-500/10 text-emerald-600 flex size-12 items-center justify-center rounded-full">
                    <CheckIcon className="size-6" />
                  </div>
                  <DialogHeader className="items-center">
                    <DialogTitle>
                      {mode === "DEPOSIT" ? "Deposit successful" : "Withdrawal successful"}
                    </DialogTitle>
                    <DialogDescription>
                      {fmtMoney(mode === "DEPOSIT" ? completedAmount : -completedAmount, { sign: true })} via{" "}
                      {METHOD}
                    </DialogDescription>
                  </DialogHeader>
                </div>
              ) : (
                <>
                  <DialogHeader>
                    <DialogTitle>
                      {mode === "DEPOSIT" ? "Confirm deposit" : "Confirm withdrawal"}
                    </DialogTitle>
                    <DialogDescription>
                      {mode === "DEPOSIT"
                        ? "Add paper cash to your trading balance. No real money moves."
                        : "Remove paper cash from your trading balance. No real money moves."}
                    </DialogDescription>
                  </DialogHeader>

                  <div className="num space-y-2 rounded-lg bg-surface-sunken p-4 text-[13px]">
                    <div className="flex justify-between">
                      <span className="font-sans text-muted-foreground">Amount</span>
                      <span className={toneClass(signedAmount)}>
                        {fmtMoney(signedAmount, { sign: true })}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="font-sans text-muted-foreground">Current balance</span>
                      <span>{fmtMoney(available)}</span>
                    </div>
                    <div className="flex justify-between border-t border-border pt-2 font-semibold">
                      <span className="font-sans">Balance after</span>
                      <span>{fmtMoney(availableAfter)}</span>
                    </div>
                  </div>

                  <DialogFooter>
                    <Button variant="outline" disabled={submitting} onClick={() => setConfirmOpen(false)}>
                      Cancel
                    </Button>
                    <Button onClick={confirmTransaction} disabled={submitting}>
                      {submitting && <Spinner className="size-4" />}
                      {submitting ? "Processing..." : "Confirm"}
                    </Button>
                  </DialogFooter>
                </>
              )}
            </DialogContent>
          </Dialog>
        </div>
      </div>
    </main>
  );
}
