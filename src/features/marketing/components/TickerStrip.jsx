import { useState } from "react";
import { Pause, Play } from "lucide-react";
import { instruments } from "@/data/market";
import { fmtMoney, fmtPct, toneClass } from "@/utils/tradiumUtils";

/* Sample tape. The marquee pauses on hover, and landing.css stops the
   animation entirely under prefers-reduced-motion. */

export function TickerStrip() {
  const [paused, setPaused] = useState(false);
  const row = (
    <div className="flex shrink-0 items-center gap-14 px-7" aria-hidden="true">
      {instruments.map((i) => (
        <div key={i.symbol} className="num flex items-center gap-3 text-[13px]">
          <span className="font-semibold text-foreground">{i.symbol}</span>
          <span className="text-muted-foreground">{fmtMoney(i.price)}</span>
          <span className={toneClass(i.changePct)}>{fmtPct(i.changePct)}</span>
        </div>
      ))}
    </div>
  );

  return (
    <div className="relative flex items-center overflow-hidden border-y border-border bg-surface">
      <div className="flex shrink-0 items-center gap-2 border-r px-4 text-xs font-medium text-muted-foreground sm:px-6">
        Sample prices
        <button type="button" className="cursor-pointer rounded p-2 hover:bg-secondary motion-reduce:hidden"
          aria-label={paused ? "Resume ticker" : "Pause ticker"} onClick={() => setPaused(!paused)}>
          {paused ? <Play size={14} /> : <Pause size={14} />}
        </button>
      </div>
      <div className="overflow-hidden py-4">
        <div className="marquee flex w-max hover:[animation-play-state:paused]"
          style={paused ? { animationPlayState: "paused" } : undefined}>
          {row}
          {row}
        </div>
      </div>

      <div
        className="pointer-events-none absolute inset-y-0 right-0 w-16 bg-gradient-to-l from-surface to-transparent"
        aria-hidden="true"
      />

      {/* One accessible, non-animated summary in place of the scrolling copy. */}
      <p className="sr-only">
        Sample NSE price tape showing ten instruments. Illustrative data, not a live feed.
      </p>
    </div>
  );
}
