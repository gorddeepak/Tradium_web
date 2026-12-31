import { useState } from "react";
import { ScreenPreview } from "./ScreenPreview";
import { SectionHeader } from "@/features/marketing/components/SectionHeader";
import tradeImg from "@/assets/screenshots/app-trade.png";
import holdingsImg from "@/assets/screenshots/app-holdings.png";
import positionsImg from "@/assets/screenshots/app-positions.png";
import ordersImg from "@/assets/screenshots/app-orders.png";
import fundsImg from "@/assets/screenshots/app-funds.png";
import marketsImg from "@/assets/screenshots/app-markets.png";

/* Authenticated product screenshots; the signup CTA is the entry point. */

const screens = [
  {
    num: "01",
    label: "Trade",
    title: "Place the order",
    accent: "on the chart.",
    body: "Choose a stock from your watchlist and review an order alongside its price history.",
    bullets: [
      "Candlestick chart, 1D to 5Y ranges.",
      "Key stats plus a 52-week range marker.",
      "Optional stop-loss and target, with a live exit preview.",
    ],
    img: tradeImg,
    alt: "Tradium trade page for Reliance with a candlestick chart, key statistics including a 52-week range marker, and a buy and sell order panel with optional stop-loss and target fields",
  },
  {
    num: "02",
    label: "Markets",
    title: "Live market",
    accent: "overview.",
    body: "See how many stocks are rising or falling, then explore the sectors behind the move.",
    bullets: [
      "Index levels as points, not rupees.",
      "Sortable table with volume and market cap.",
      "Heatmap sized by market cap, coloured by the day's move.",
    ],
    img: marketsImg,
    alt: "Tradium markets page showing NIFTY 50 index levels, breadth stat, a sortable constituent table with volume and market cap, and a sector heatmap",
  },
  {
    num: "03",
    label: "Holdings",
    title: "Your holdings,",
    accent: "priced live.",
    body: "Compare the latest available price with your average purchase price.",
    bullets: [
      "Invested, current value, P&L and day's change up top.",
      "Sortable table — filter by symbol, gainers or losers.",
      "A portfolio treemap, sized by your stake.",
    ],
    img: holdingsImg,
    alt: "Tradium holdings table showing quantity, average price, last traded price, market value and profit and loss per stock, with a portfolio allocation treemap below",
  },
  {
    num: "04",
    label: "Positions",
    title: "Margin positions,",
    accent: "kept separate.",
    body: "Track intraday exposure separately from your long-term holdings.",
    bullets: [
      "Net P&L, exposure and open-leg count at a glance.",
      "Long and short sides, badged per row.",
      "Review a square-off or set stop-loss and target prices.",
    ],
    img: positionsImg,
    alt: "Tradium positions page showing long and short intraday legs with side badges, entry and last traded prices, and net profit and loss",
  },
  {
    num: "05",
    label: "Orders",
    title: "The whole",
    accent: "audit trail.",
    body: "Every order you’ve sent, kept — including the ones that went nowhere.",
    bullets: [
      "Turnover and working orders up top.",
      "Bracket exit legs carry an Exit badge.",
      "Partial fills show filled vs ordered.",
    ],
    img: ordersImg,
    alt: "Tradium orders page with status tabs and a full order history including partially filled orders and bracket exit legs",
  },
  {
    num: "06",
    label: "Funds",
    title: "Your money,",
    accent: "accounted for.",
    body: "What you can deploy, what’s already committed, and the ledger explaining the gap between them.",
    bullets: [
      "Available, used and total balance — plus realized P&L.",
      "Add or withdraw instantly with paper cash.",
      "Money out reads red.",
    ],
    img: fundsImg,
    alt: "Tradium funds page showing available balance, used margin, realized profit and loss, a margin utilisation bar and transaction history",
  },
];

export function ScreenShowcase() {
  const [screen, setScreen] = useState(screens[0]);

  return (
    <section id="screens" className="mx-auto max-w-[1440px] scroll-mt-16 px-6 py-16 lg:px-24 lg:py-24">
      <SectionHeader eyebrow="Product tour">
        Six screens. <span className="text-accent">One account.</span>
      </SectionHeader>
      <div role="group" aria-label="Choose a screen" className="mt-8 grid grid-cols-3 border-b border-border sm:flex sm:gap-8">
        {screens.map(item => (
          <button key={item.label} aria-pressed={item === screen} onClick={() => setScreen(item)}
            className="border-b-2 border-transparent py-3 text-sm font-semibold text-muted-foreground hover:text-foreground aria-pressed:border-accent aria-pressed:text-foreground">
            {item.label}
          </button>
        ))}
      </div>
      <div className="mt-8 grid items-center gap-8 lg:mt-12 lg:grid-cols-[2fr_3fr] lg:gap-16">
        <div aria-live="polite">
          <p className="num mb-4 text-xs text-muted-foreground">
            <span className="text-accent">{screen.num}</span> / 06
          </p>
          <h3 className="text-2xl font-bold tracking-tight lg:text-3xl">
            {screen.title} <span className="text-accent">{screen.accent}</span>
          </h3>
          <p className="mt-4 max-w-md text-pretty leading-relaxed text-muted-foreground">{screen.body}</p>
          <ul className="mt-6 space-y-3 border-l-2 border-accent pl-5 text-sm leading-relaxed">
            {screen.bullets.map(text => <li key={text}>{text}</li>)}
          </ul>
        </div>
        <ScreenPreview key={screen.label} {...screen} />
      </div>
    </section>
  );
}
