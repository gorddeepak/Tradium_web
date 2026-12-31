import { ScreenPreview } from "./ScreenPreview";
import { CtaLink } from "@/features/marketing/components/CtaLink";
import { ROUTES } from "@/pages/routes/routes";
import dashboardImg from "@/assets/screenshots/app-dashboard.png";

/* Stacked hero: left-aligned type on a warm-grey ground, then the dashboard
 * screenshot in a black bezel. */

export function Hero() {

  return (
    <section className="relative overflow-hidden bg-surface-sunken pt-28 pb-14 sm:pt-32 lg:pt-36 lg:pb-20">
      {/* Ruled background anchored to the top, faded out at the edges by the
          mask so it has no hard cutoff. */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-[44rem]"
        style={{
          backgroundImage:
            "linear-gradient(to right, hsl(0 0% 0% / 0.05) 1px, transparent 1px), linear-gradient(to bottom, hsl(0 0% 0% / 0.05) 1px, transparent 1px)",
          backgroundSize: "76px 76px, 76px 76px",
          maskImage: "radial-gradient(ellipse 92% 92% at 30% 0%, #000 32%, transparent 80%)",
        }}
        aria-hidden="true"
      />

      <div className="relative z-10 mx-auto max-w-[1440px] px-6 lg:px-24">
        <div className="max-w-5xl">
          {/* A quiet pill — the headline should be read first. */}
          <span className="animate-rise mb-7 inline-flex items-center gap-2 rounded-full border border-border bg-surface py-1.5 pl-2.5 pr-3.5">
            <span className="size-2 animate-pulse rounded-full bg-positive" aria-hidden="true" />
            <span className="font-display text-[13px] font-medium tracking-tight text-muted-foreground">
              Powered by{" "}
              <span className="font-extrabold text-foreground">
                Nova AI<span className="text-accent">.</span>
              </span>
            </span>
          </span>

          {/* One span per line so each animates in turn; keep delay utilities
              longhand. */}
          <h1
            className="font-display text-[clamp(1.65rem,8.35vw,5.5rem)] font-bold tracking-[-0.05em]"
            style={{ lineHeight: 1.03 }}
          >
            {/* Only the first line stays out of focus. */}
            <span className="animate-focus-in [animation-delay:120ms] block text-foreground/70">
              Focus on what matters.
            </span>
            <span className="animate-rise [animation-delay:300ms] block">
              Beyond numbers.
            </span>
            <span className="animate-rise [animation-delay:480ms] block text-accent">
              See the big picture.
            </span>
          </h1>

          {/* Subhead and buttons animate as one unit. */}
          <div className="animate-rise [animation-delay:700ms]">
            <p className="mt-6 max-w-[32rem] text-pretty text-base leading-relaxed sm:text-lg text-muted-foreground">
              Practice trading NSE stocks with virtual money. Track your returns and ask Nova AI what moved your portfolio.
            </p>

            <div className="mt-8 flex flex-wrap gap-3 max-sm:[&>a]:flex-1 max-sm:[&>a]:justify-center max-sm:[&>a]:whitespace-nowrap max-sm:[&>a]:px-3">
              <CtaLink to={ROUTES.signup} size="md" arrow>
                Start practicing
              </CtaLink>
              <CtaLink href="#screens" variant="outline" size="md">
                Take a tour
              </CtaLink>
            </div>
          </div>
        </div>

        <div className="animate-rise mx-auto mt-12 max-w-[1040px] rounded-2xl bg-ink p-1.5 shadow-2xl [animation-delay:880ms] sm:mt-16 sm:rounded-[1.75rem] sm:p-3">
          <ScreenPreview label="Dashboard" img={dashboardImg} hero
            alt="Tradium dashboard showing net worth, portfolio performance, holdings and a watchlist" />
        </div>
      </div>
    </section>
  );
}
