import { useEffect, useRef } from "react";
import { createChart, CandlestickSeries } from "lightweight-charts";

// Lightweight Charts requires RGB or hex values for the theme colours.
function chartColors() {
  return document.documentElement.classList.contains("dark")
    ? { mutedForeground: "#a3a3a3", border: "#383838", positive: "#42d880", negative: "#f87171" }
    : { mutedForeground: "#737373", border: "#e5e5e5", positive: "#16a34a", negative: "#dc2626" };
}

/* fitKey identifies the dataset; a new one refits the view. */
export function CandleChart({ candles, latestPrice, height = 320, expanded = false, fitKey }) {
  const containerRef = useRef(null);
  // create the chart once; refs let data update without rebuilding
  const chartRef = useRef(null);
  const seriesRef = useRef(null);
  const priceLineRef = useRef(null);
  const candlesRef = useRef([]);

  useEffect(() => {
    if (!containerRef.current) return;

    let colors = chartColors();
    const chart = createChart(containerRef.current, {
      height,
      layout: {
        background: { color: "transparent" },
        textColor: colors.mutedForeground,
        fontFamily: "JetBrains Mono, monospace",
        attributionLogo: false, // hides the "Charting by TradingView" badge
      },
      grid: {
        vertLines: { visible: false },
        horzLines: { color: colors.border },
      },
      timeScale: {
        borderColor: colors.border,
        timeVisible: true,
        lockVisibleTimeRangeOnResize: true,
        secondsVisible: false,
      },
      rightPriceScale: { borderColor: colors.border },
    });

    const series = chart.addSeries(CandlestickSeries, {
      upColor: colors.positive,
      downColor: colors.negative,
      borderVisible: false,
      wickUpColor: colors.positive,
      wickDownColor: colors.negative,
      priceLineVisible: false,
      lastValueVisible: false,
    });

    chartRef.current = chart;
    seriesRef.current = series;

    /* OHLC tooltip, our own div. */
    const container = containerRef.current;
    const tooltip = document.createElement("div");
    tooltip.style.cssText = [
      "position: absolute",
      "display: none",
      "pointer-events: none",
      "z-index: 10",
      "padding: 6px 8px",
      "border-radius: 8px",
      "border: 1px solid var(--border)",
      "background: var(--surface)",
      "box-shadow: 0 8px 24px -12px rgb(0 0 0 / 0.25)",
      "font-family: var(--font-mono)",
      "font-size: 12px",
      "line-height: 1.6",
      "white-space: nowrap",
    ].join("; ");
    container.appendChild(tooltip);

    chart.subscribeCrosshairMove((param) => {
      const data = param.seriesData?.get?.(series);
      if (!param.point || !data || data.open === undefined) {
        tooltip.style.display = "none";
        return;
      }
      const up = data.close >= data.open;
      const color = up ? colors.positive : colors.negative;
      const fmt = (v) => v.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

      // % change vs the previous candle's close
      const idx = candlesRef.current.findIndex(c => c.time === param.time);
      const prevClose = idx > 0 ? candlesRef.current[idx - 1].close : data.open;
      const pct = ((data.close - prevClose) / prevClose) * 100;
      const pctColor = pct >= 0 ? colors.positive : colors.negative;

      const row = (label, value, valueColor) =>
        `<span style="color: var(--muted-foreground)">${label}</span>` +
        `<b style="color: ${valueColor}; justify-self: end">${value}</b>`;
      tooltip.innerHTML =
        `<div style="display: grid; grid-template-columns: auto auto; column-gap: 14px; row-gap: 2px">` +
        row("Open", fmt(data.open), color) +
        row("High", fmt(data.high), color) +
        row("Low", fmt(data.low), color) +
        row("Close", fmt(data.close), color) +
        `</div>` +
        `<div style="margin-top: 4px; padding-top: 4px; border-top: 1px solid var(--border)">` +
        `<span style="color: var(--muted-foreground)">Change</span> ` +
        `<b style="color: ${pctColor}">${pct >= 0 ? "+" : ""}${pct.toFixed(2)}%</b>` +
        `</div>`;

      // flip left near the right edge so it doesn't clip
      tooltip.style.display = "block";
      const tooltipWidth = tooltip.offsetWidth;
      const left = param.point.x + tooltipWidth + 20 > container.clientWidth
        ? param.point.x - tooltipWidth - 12
        : param.point.x + 12;
      tooltip.style.left = `${Math.max(4, left)}px`;
      tooltip.style.top = "8px";
    });

    const resize = new ResizeObserver(() => {
      const width = container.clientWidth;
      chart.applyOptions({ width, height: expanded ? container.clientHeight : width < 520 ? Math.min(height, 260) : height });
    });
    resize.observe(container);
    const theme = new MutationObserver(() => {
      colors = chartColors();
      const { border, positive, negative } = colors;
      series.applyOptions({ upColor: positive, downColor: negative, wickUpColor: positive, wickDownColor: negative });
      chart.applyOptions({
        layout: { textColor: colors.mutedForeground },
        grid: { horzLines: { color: border } },
        timeScale: { borderColor: border },
        rightPriceScale: { borderColor: border },
      });
    });
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });

    return () => {
      resize.disconnect();
      theme.disconnect();
      tooltip.remove();
      chart.remove();
      chartRef.current = null;
      seriesRef.current = null;
      priceLineRef.current = null;
    };
  }, [height, expanded]);

  // Update data without resetting zoom; refit only when fitKey changes.
  useEffect(() => {
    if (!seriesRef.current || candles.length === 0) return;
    candlesRef.current = candles;
    seriesRef.current.setData(candles);
  }, [candles, height, expanded]);

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    chart.priceScale("right").applyOptions({ autoScale: true });
    chart.timeScale().fitContent();
  }, [fitKey, height, expanded]);

  useEffect(() => {
    const series = seriesRef.current;
    if (!series) return;

    if (!Number.isFinite(latestPrice) || latestPrice <= 0) {
      if (priceLineRef.current) series.removePriceLine(priceLineRef.current);
      priceLineRef.current = null;
      return;
    }

    if (priceLineRef.current) {
      priceLineRef.current.applyOptions({ price: latestPrice });
    } else {
      priceLineRef.current = series.createPriceLine({
        price: latestPrice,
        color: "#2563eb",
        lineWidth: 1,
        axisLabelVisible: true,
        title: "LTP",
      });
    }
  }, [latestPrice, height, expanded]);

  return <div ref={containerRef} className={expanded ? "relative h-[min(65dvh,calc(90dvh-10rem))] w-full" : "relative w-full"} />;
}
