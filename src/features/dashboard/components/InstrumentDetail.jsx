import { parsePrice, parseQuantity } from "@/utils/tradeInput";
import { isUsablePrice } from "../quotes/quoteMerge";
import { QuantityInput } from "./QuantityInput";
import { Maximize2, RotateCcw } from "lucide-react";
import { DataError } from "./DataError";
import { useState } from "react";
import { useParams } from "react-router-dom";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ExitPreview, RangePills, Sunken, FIELD_LABEL, estimateCharges, fmtMoney, fmtPct, fmtVolume, holdingMetrics, positionPnl, toneClass, validateExits, PnlValue } from "@/utils/tradiumUtils";
import { CandleChart } from "@/features/dashboard/components/CandleChart";
import { useInstrument } from "@/features/dashboard/hooks/useInstrument";
import { useFunds } from "@/features/dashboard/FundsContext";
import { useHoldings } from "@/features/dashboard/hooks/useHoldings";
import { usePositions } from "@/features/dashboard/hooks/usePositions";
import { placeOrder } from "@/services/api";
import { cn } from "@/utils/utils";

const ranges = ["1D", "5D", "1M", "6M", "1Y", "5Y", "ALL"];

/* The detail pane on the right of the watchlist: chart, stats, order ticket. */
export function InstrumentDetail() {
  const { symbol } = useParams();
  const [range, setRange] = useState("1M");
  return <InstrumentTicket key={symbol} symbol={symbol} range={range} setRange={setRange} />;
}

function InstrumentTicket({ symbol, range, setRange }) {
  const { instrument, candles, candlesError, instrumentLoading, candlesLoading } = useInstrument(symbol, range);
  const { funds, error: fundsError, refresh: refreshFunds } = useFunds();
  const { holdings, error: holdingsError, refresh: refreshHoldings } = useHoldings();
  // feeds the "Your position" strip
  const { positions, error: positionsError, refresh: refreshPositions } = usePositions();

  const [zoomReset, setZoomReset] = useState(0);
  const [side, setSide] = useState("BUY");
  const [orderType, setOrderType] = useState("MARKET");
  const [product, setProduct] = useState("CNC");
  const [qty, setQty] = useState("10");
  const [limitPrice, setLimitPrice] = useState("");
  // optional bracket: server adds SL/target exits when the order fills
  const [slTrigger, setSlTrigger] = useState("");
  const [tpPrice, setTpPrice] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [confirming, setConfirming] = useState(false);

  // Rendered inside the pane, so the watchlist rail stays.
  if (fundsError || holdingsError || positionsError) return <DataError />;
  if (instrumentLoading && !instrument) {
    return (
      <div className="space-y-6">
        <div className="skeleton-shimmer h-24 w-full rounded-xl" />
        <div className="skeleton-shimmer h-[426px] w-full rounded-xl" />
      </div>
    );
  }
  if (!instrument) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center rounded-xl border border-border bg-surface text-sm text-muted-foreground shadow-xs">
        Instrument not found.
      </div>
    );
  }

  const quantity = parseQuantity(qty);
  const execPrice = orderType === "MARKET" ? instrument.price : parsePrice(limitPrice);
  const total = quantity && isUsablePrice(execPrice) ? execPrice * quantity : null;
  const available = funds ? funds.available : 0;
  // MIS blocks cash either way; CNC only on buy.
  const blocksCash = side === "BUY" || product === "MIS";
  const insufficientFunds = blocksCash && total > available;
  // CNC sells can't exceed held qty; MIS shorts are allowed.
  const holding = holdings.find((h) => h.symbol === instrument.symbol && h.exchange === instrument.exchange);
  const heldQty = holding?.qty ?? 0;
  const avgPrice = holding?.avgPrice ?? 0;
  const insufficientHoldings = side === "SELL" && product !== "MIS" && quantity > heldQty;
  // Indicative charges only — nothing is debited.
  const charges = estimateCharges({ side, product, turnover: total ?? 0 });

  // The "Your position" strip, from both books.
  const holdingM = holding ? holdingMetrics(holding) : null;
  const legs = positions.filter((p) => p.symbol === instrument.symbol);
  const allowExits = product !== "CNC" || side === "BUY";
  const stop = allowExits ? parsePrice(slTrigger) : 0;
  const target = allowExits ? parsePrice(tpPrice) : 0;

  const stats = [
    { label: "Open", value: fmtMoney(instrument.open) },
    { label: "Prev close", value: fmtMoney(instrument.prevClose) },
    { label: "Volume", value: instrument.volume == null ? "Unavailable" : fmtVolume(instrument.volume) },
    { label: "Exchange", value: instrument.exchange },
  ];

  const periodPicker = (
    <RangePills values={ranges} active={range} onChange={setRange} />
  );

  const resetZoom = (
    <Button type="button" variant="ghost" size="icon" aria-label="Reset chart zoom"
      title="Reset chart zoom" disabled={candlesLoading || !candles.length}
      onClick={() => setZoomReset(value => value + 1)}>
      <RotateCcw />
    </Button>
  );

  function renderChart(expanded = false) {
    if (candlesLoading || candlesError || !candles.length) {
      return (
        <div role="status" className={cn("grid place-items-center text-sm text-muted-foreground",
          expanded ? "h-[min(65dvh,calc(90dvh-10rem))]" : "h-[260px] sm:h-[378px]")}>
          {candlesLoading ? "Loading chart…" : "Chart unavailable for this period."}
        </div>
      );
    }
    return <CandleChart candles={candles} latestPrice={instrument.price} expanded={expanded}
      height={378} fitKey={symbol + range + ":" + zoomReset} />;
  }

  /* Submit only validates; the dialog places the order. */
  function reviewOrder(e) {
    e.preventDefault();
    if (!quantity) return;
    if (!isUsablePrice(execPrice)) {
      return toast.error(orderType === "LIMIT" ? "Enter a positive limit price with up to four decimals" : "Market price unavailable");
    }
    const problem = validateExits({
      sl: stop,
      tp: target,
      ltp: instrument.price,
      isLong: side === "BUY",
    });
    if (problem) return toast.error(problem);
    setConfirming(true);
  }

  async function confirmOrder() {
    setSubmitting(true);
    try {
      await placeOrder({
        symbol: instrument.symbol,
        name: instrument.name,
        exchange: instrument.exchange,
        side,
        type: orderType,
        product,
        qty: quantity,
        price: execPrice,
        triggerPrice: 0,
        slTrigger: stop,
        tpPrice: target,
      });
      setConfirming(false);
      // refresh so every readout updates right away
      refreshFunds();
      refreshHoldings();
      refreshPositions();
      toast.success(`${side === "BUY" ? "Buy" : "Sell"} order placed for ${quantity} ${instrument.symbol}`, {
        description: `Estimated value ${fmtMoney(total)}`,
      });
    } catch (err) {
      toast.error(err.message || "Order failed");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <header className="animate-entry flex flex-wrap items-end justify-between gap-4 border-b border-border pb-6">
        <div>
          <div className="mb-1.5 flex items-center gap-3">
            <h1 className="font-display text-2xl font-extrabold tracking-tight">{instrument.symbol}</h1>
            <span className="rounded border border-border px-2 py-0.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {instrument.exchange}
            </span>
          </div>
          <p className="text-sm text-muted-foreground">{instrument.name}</p>
        </div>
        <div className="sm:text-right">
          <p className="num text-2xl">{fmtMoney(instrument.price)}</p>
          <p className={cn("num mt-0.5 text-[13px]", toneClass(instrument.change))}>
            {fmtMoney(instrument.change, { sign: true })} ({fmtPct(instrument.changePct)}) today
          </p>
        </div>
      </header>

      <div className="grid grid-cols-2 gap-3 lg:hidden">
        {["BUY", "SELL"].map(value => (
          <button key={value} className={cn("h-11 rounded-lg text-sm font-semibold text-white", value === "BUY" ? "bg-accent" : "bg-foreground text-background")}
            onClick={() => {
              setSide(value);
              document.getElementById("order-ticket").focus();
              document.getElementById("order-ticket").scrollIntoView({ block: "start" });
            }}>
            {value === "BUY" ? "Buy" : "Sell"} {instrument.symbol}
          </button>
        ))}
      </div>

      {/* Your exposure to this symbol, one line per book. */}
      {(holdingM || legs.length > 0) && (
        <div className="animate-entry space-y-1.5 rounded-xl border border-border bg-surface p-4 text-[12px] shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Your position</p>
          {holdingM && (
            <div className="flex flex-wrap items-baseline justify-between gap-x-4">
              <p className="text-muted-foreground">
                CNC · <span className="num">{heldQty} qty</span> @{" "}
                <span className="num">{fmtMoney(avgPrice)}</span> avg · worth{" "}
                <span className="num">{fmtMoney(holdingM.value)}</span>
              </p>
              <PnlValue value={holdingM.pnl} pct={holdingM.pnlPct} className="font-medium" />
            </div>
          )}
          {legs.map((position) => {
            const positionM = positionPnl(position);
            return <div key={position._id} className="flex flex-wrap items-baseline justify-between gap-x-4">
              <p className="text-muted-foreground">
                MIS · {position.side} <span className="num">{position.qty}</span> @{" "}
                <span className="num">{fmtMoney(position.entry)}</span> entry
              </p>
              <PnlValue value={positionM.pnl} pct={positionM.pnlPct} className="font-medium" />
            </div>;
          })}
        </div>
      )}

      <Sunken className="animate-entry [animation-delay:100ms]">
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <h2 className="mr-auto text-sm font-semibold">Price action</h2>
          <div className="order-last flex w-full justify-center sm:order-none sm:w-auto">
            {periodPicker}
          </div>
          {resetZoom}
          <Dialog>
            <DialogTrigger asChild>
              <Button variant="outline" size="icon" aria-label="Expand chart" title="Expand chart">
                <Maximize2 />
              </Button>
            </DialogTrigger>
            <DialogContent className="gap-3 p-3 sm:max-w-[95vw] sm:p-5">
              <div className="flex min-w-0 items-start justify-between gap-1 pr-8">
                <DialogHeader className="min-w-0 gap-1">
                  <DialogTitle>{instrument.symbol} · {fmtMoney(instrument.price)}</DialogTitle>
                  <DialogDescription>{instrument.exchange} · Candlestick · {range}</DialogDescription>
                </DialogHeader>
                {resetZoom}
              </div>
              <div className="flex min-w-0">{periodPicker}</div>
              <div className="min-w-0">{renderChart(true)}</div>
            </DialogContent>
          </Dialog>
        </div>
        {renderChart()}
      </Sunken>

      {/* Statistics and the ticket share a row at lg, stack below. */}
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <Sunken className="animate-entry order-last lg:order-first [animation-delay:200ms]">
          <h2 className="mb-6 text-sm font-semibold">Key statistics</h2>
          <div className="grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-4 lg:grid-cols-2">
            {stats.map((s) => (
              <div key={s.label} className="border-l border-border pl-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{s.label}</p>
                <p className="num mt-1 text-base">{s.value}</p>
              </div>
            ))}
          </div>
          <div className="mt-6 space-y-6 border-t border-border pt-5">
            <PriceRange label="Day range" low={instrument.low} high={instrument.high} price={instrument.price} />
            <PriceRange label="52-week range" low={instrument.week52Low} high={instrument.week52High} price={instrument.price} />
          </div>
        </Sunken>

        <Sunken className="animate-entry [animation-delay:300ms]">
          <h2 id="order-ticket" tabIndex={-1} className="mb-4 scroll-mt-28 text-base font-semibold">
            Order ticket · {instrument.symbol}
          </h2>
          <div className="mb-5 grid grid-cols-2 gap-2">
            {["BUY", "SELL"].map((s) => (
              <Button
                key={s} aria-pressed={s === side}
                type="button"
                onClick={() => setSide(s)}
                className={cn(
                  "h-11 rounded-md py-2 text-sm font-semibold uppercase tracking-wide transition-all",
                  s === side
                    ? s === "BUY" ? "bg-accent text-accent-foreground" : "bg-foreground text-background hover:bg-foreground/90"
                    : "bg-transparent hover:bg-secondary border border-border text-muted-foreground hover:text-foreground"
                )}
              >
                {s}
              </Button>
            ))}
          </div>

          <form onSubmit={reviewOrder} className="space-y-4">
            {/* Order type gets its own row; qty and price pair below it. */}
            <div>
              <label className={FIELD_LABEL}>Order type</label>
              <div className="flex gap-1 rounded-lg bg-secondary p-1">
                {["MARKET", "LIMIT"].map((t) => (
                  <Button
                    key={t} aria-pressed={t === orderType}
                    type="button"
                    onClick={() => setOrderType(t)}
                    className={cn(
                      "flex-1 rounded-md px-2 py-2 text-xs font-semibold transition-all",
                      t === orderType ? "bg-surface hover:bg-surface shadow-sm ring-1 ring-black/5 text-accent" : "bg-transparent hover:bg-surface text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {t}
                  </Button>
                ))}
              </div>
            </div>
            <div>
              <label className={FIELD_LABEL}>Product</label>
              <div className="flex gap-1 rounded-lg bg-secondary p-1">
                {["CNC", "MIS"].map((p) => (
                  <Button
                    key={p} aria-pressed={p === product}
                    type="button"
                    onClick={() => setProduct(p)}
                    className={cn(
                      "flex-1 rounded-md px-2 py-2 text-xs font-semibold capitalize transition-all",
                      p === product ? "bg-surface hover:bg-surface shadow-sm ring-1 ring-black/5 text-accent" : "bg-transparent hover:bg-surface text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {p === "CNC" ? "Delivery" : "Intraday"} · {p}
                  </Button>
                ))}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="qty" className={FIELD_LABEL}>Quantity</label>
                <QuantityInput value={qty} onChange={setQty} />
                {!quantity && (
                  <p role="alert" className="mt-1 text-xs text-destructive">Use a whole number from 1 to 2,147,483,647.</p>
                )}
              </div>
              <div>
                <label htmlFor="price" className={FIELD_LABEL}>Price</label>
                <Input
                  id="price"
                  inputMode="decimal"
                  disabled={orderType === "MARKET"}
                  value={orderType === "MARKET" ? "At market" : limitPrice}
                  onChange={(e) => setLimitPrice(e.target.value)}
                  className="num"
                />
              </div>
            </div>

            {allowExits && (
              <details className="rounded-lg border border-border px-3 py-2">
                <summary className="cursor-pointer py-2 text-sm font-medium">
                  Stop-loss and target {slTrigger || tpPrice ? "· Configured" : "· Optional"}
                </summary>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="sl" className={FIELD_LABEL}>
                      Stop-loss trigger <span className="font-normal normal-case">(optional)</span>
                    </label>
                    <Input
                      id="sl"
                      inputMode="decimal"
                      placeholder="—"
                      value={slTrigger}
                      onChange={(e) => setSlTrigger(e.target.value)}
                      className="num"
                    />
                  </div>
                  <div>
                    <label htmlFor="tp" className={FIELD_LABEL}>
                      Target price <span className="font-normal normal-case">(optional)</span>
                    </label>
                    <Input
                      id="tp"
                      inputMode="decimal"
                      placeholder="—"
                      value={tpPrice}
                      onChange={(e) => setTpPrice(e.target.value)}
                      className="num"
                    />
                  </div>
                </div>

                {/* Exits compare against avgPrice if held, else the live/limit price. */}
                <ExitPreview
                  sl={stop}
                  tp={target}
                  isLong={side === "BUY"}
                  refPrice={heldQty > 0 ? avgPrice : execPrice}
                  ltp={instrument.price}
                  qty={quantity}
                />
              </details>
            )}

            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-border pt-4">
              <div className="text-[12px]">
                <span className="text-muted-foreground">Estimated total </span>
                <span className="num font-medium">{fmtMoney(total)}</span>

                {/* One line for what the order costs the balance, one for what it becomes. */}
                {total == null ? null : product === "MIS" ? (
                  insufficientFunds ? (
                    <p className="num mt-0.5 text-destructive">
                      Insufficient funds — only {fmtMoney(available)} available
                    </p>
                  ) : (
                    <p className="mt-0.5 text-muted-foreground">
                      Margin required {fmtMoney(total)} · {side === "BUY"
                        ? "opens a long — profit if price rises"
                        : "opens a short — profit if price falls"} · released at square off
                    </p>
                  )
                ) : side === "BUY" ? (
                  <p className={cn("num mt-0.5", insufficientFunds ? "text-destructive" : "text-muted-foreground")}>
                    {insufficientFunds
                      ? `Insufficient funds — only ${fmtMoney(available)} available`
                      : `${fmtMoney(total)} blocked · ${fmtMoney(available)} available`}
                  </p>
                ) : (
                  <p className={cn("num mt-0.5", insufficientHoldings ? "text-destructive" : "text-muted-foreground")}>
                    {insufficientHoldings
                      ? `You only hold ${heldQty} ${instrument.symbol}`
                      : `${heldQty} ${instrument.symbol} in holdings — proceeds arrive on execution`}
                  </p>
                )}
              </div>
              <Button
                type="submit"
                disabled={submitting || !quantity || insufficientFunds || insufficientHoldings}
                className={cn(
                  "h-11 w-full rounded-lg px-6 py-3 text-sm font-semibold transition-transform active:scale-[0.99] disabled:opacity-50",
                  side === "BUY" ? "bg-accent text-accent-foreground" : "bg-foreground text-background hover:bg-foreground/90"
                )}
              >
                {submitting ? "Placing order..." : side === "BUY" ? "Review buy order" : "Review sell order"}
              </Button>
            </div>
          </form>
        </Sunken>
      </div>

      {/* The order is restated in plain rows before it goes anywhere. */}
      <Dialog open={confirming} onOpenChange={(open) => !submitting && setConfirming(open)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Confirm {side.toLowerCase()} order</DialogTitle>
            <DialogDescription>
              {instrument.symbol} · {instrument.exchange} · {product}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2.5 text-[13px]">
            {[
              {
                label: "Order type",
                value: orderType === "MARKET" ? "Market" : `Limit @ ${fmtMoney(execPrice)}`,
              },
              { label: "Quantity", value: String(quantity) },
              ...(stop > 0
                ? [{ label: "Stop-loss", value: `triggers at ${fmtMoney(parsePrice(slTrigger))}` }]
                : []),
              ...(target > 0
                ? [{ label: "Target", value: `${side === "BUY" ? "sells" : "buys"} at ${fmtMoney(target)}` }]
                : []),
              { label: "Estimated total", value: fmtMoney(total) },
              ...(product === "MIS"
                ? [{ label: "Margin required", value: fmtMoney(total) }]
                : []),
              ...(side === "BUY"
                ? [{ label: "Available balance", value: fmtMoney(available) }]
                : []),
              ...(side === "SELL" && product !== "MIS"
                ? [{ label: "In holdings", value: `${heldQty} ${instrument.symbol}` }]
                : []),
              ...(side === "SELL" && product === "MIS"
                ? [{ label: "Result", value: "Opens a short position" }]
                : []),
            ].map((row) => (
              <div key={row.label} className="flex items-center justify-between border-b border-border pb-2.5 last:border-0 last:pb-0">
                <span className="text-muted-foreground">{row.label}</span>
                <span className="num font-medium">{row.value}</span>
              </div>
            ))}
            {/* Indicative charges only — nothing is debited. */}
            <div className="rounded-lg bg-surface-sunken p-3 text-[12px]">
              <div className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Estimated charges
              </div>
              <div className="num space-y-1">
                <div className="flex justify-between"><span className="text-muted-foreground">Brokerage</span><span>{fmtMoney(charges.brokerage)}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">STT</span><span>{fmtMoney(charges.stt)}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Exchange txn</span><span>{fmtMoney(charges.txnCharges)}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">SEBI charges</span><span>{fmtMoney(charges.sebi)}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">GST</span><span>{fmtMoney(charges.gst)}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Stamp duty</span><span>{fmtMoney(charges.stampDuty)}</span></div>
                <div className="flex justify-between border-t border-border pt-1 font-medium"><span>Total charges</span><span>{fmtMoney(charges.total)}</span></div>
              </div>
            </div>
          </div>
          <DialogFooter className="gap-2">
            {side === "SELL" && insufficientHoldings && (
              <p className="num self-center text-[12px] text-destructive">
                You only hold {heldQty} {instrument.symbol} — reduce the quantity
              </p>
            )}
            <button
              type="button"
              onClick={() => setConfirming(false)}
              disabled={submitting}
              className="rounded-md border border-border px-4 py-2 text-[12px] font-semibold text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={confirmOrder}
              disabled={submitting || total == null || insufficientHoldings || insufficientFunds}
              className={cn(
                "rounded-md px-4 py-2 text-[12px] font-semibold transition-transform active:scale-[0.99] disabled:opacity-50",
                side === "BUY" ? "bg-accent text-accent-foreground" : "bg-foreground text-background hover:bg-foreground/90"
              )}
            >
              {submitting ? "Placing order..." : `Confirm ${side.toLowerCase()}`}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// Placeholder pane before a symbol is picked — no auto-select, no fetches.
export function InstrumentEmpty() {
  return (
    <div className="animate-entry flex min-h-[60vh] flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-surface p-8 text-center">
      <p className="text-sm font-semibold">Select an instrument</p>
      <p className="max-w-xs text-[13px] text-muted-foreground">
        Pick a symbol from the list to see its chart, key statistics and place an order.
      </p>
    </div>
  );
}

function PriceRange({ label, low, high, price }) {
  const valid = isUsablePrice(low) && isUsablePrice(high) && high >= low;
  const inRange = valid && isUsablePrice(price) && price >= low && price <= high;
  const percent = inRange && high > low ? ((price - low) / (high - low)) * 100 : 50;

  return (
    <div className="text-xs">
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-medium">{label}</span>
        <span className="num text-muted-foreground">
          {!valid ? "Unavailable" : inRange ? fmtMoney(price) : null}
        </span>
      </div>
      {valid && (
        <>
          <div aria-hidden="true" className="relative my-3 h-1 rounded-full bg-secondary">
            {inRange && <span className="absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface bg-foreground"
              style={{ left: percent + "%" }} />}
          </div>
          <div className="num flex justify-between text-muted-foreground">
            <span><span className="sr-only">Low </span>{fmtMoney(low)}</span>
            <span><span className="sr-only">High </span>{fmtMoney(high)}</span>
          </div>
        </>
      )}
    </div>
  );
}
