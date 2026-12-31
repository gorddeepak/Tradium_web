import { useState } from "react";
import { NavLink, Link, useLocation } from "react-router-dom";
import { ChartCandlestick, ChartNoAxesCombined, Ellipsis, House, PieChart, Sparkles } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useFunds } from "../FundsContext";
import { fmtMoney } from "@/utils/tradiumUtils";
import { AccountMenu } from "./AccountMenu";
import { GlobalSearch } from "./GlobalSearch";
import { LivePriceBadge } from "../quotes/LivePriceBadge";
import { ROUTES } from "@/pages/routes/routes";

const links = [
  { to: ROUTES.dashboard, label: "Dashboard", mobile: "Home", icon: House },
  { to: ROUTES.markets, label: "Markets", icon: ChartNoAxesCombined },
  { to: ROUTES.watchlist, label: "Trade", icon: ChartCandlestick },
  { to: ROUTES.holdings, label: "Holdings", mobile: "Portfolio", icon: PieChart },
  { to: ROUTES.positions, label: "Positions" },
  { to: ROUTES.orders, label: "Orders" },
  { to: ROUTES.funds, label: "Funds" },
];

export default function TopBar({ onOpenAssistant }) {
  const { funds } = useFunds();
  const [searchOpen, setSearchOpen] = useState(false);
  const { pathname } = useLocation();
  const more = links.slice(4);
  return (
    <>
      <header className="sticky top-0 z-40 border-b border-border bg-background/90 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-2 px-3 sm:px-6">
          <BrandLogo to={ROUTES.dashboard} />
          <nav className="hidden h-full gap-4 text-sm font-medium lg:flex xl:gap-6">
            {links.map(({ to, label }) => (
              <NavLink key={to} to={to} end={to === ROUTES.dashboard}
                className="flex items-center border-b-2 border-transparent text-muted-foreground hover:text-foreground aria-[current=page]:border-accent aria-[current=page]:text-foreground">
                {label}
              </NavLink>
            ))}
          </nav>
          <div className="flex items-center gap-1 sm:gap-3">
            <GlobalSearch pages={links} open={searchOpen} onOpenChange={setSearchOpen} />
            <LivePriceBadge className="hidden sm:inline-flex" />
            <button aria-label="Ask Nova AI" onClick={onOpenAssistant}
              className="flex h-10 items-center gap-1.5 rounded-md bg-foreground px-3 text-[13px] font-extrabold tracking-tight text-background hover:opacity-85 sm:h-8">
              <Sparkles size={15} className="text-accent" />
              <span className="hidden sm:inline">Ask Nova AI<span className="text-accent">.</span></span>
            </button>
            <div className="flex items-center gap-3 sm:rounded-md sm:border sm:border-border sm:bg-surface sm:px-3 sm:py-1 sm:shadow-xs">
              <Link to={ROUTES.funds} className="hidden border-r border-border pr-3 text-right sm:block lg:hidden xl:block">
                <span className="block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Available balance</span>
                <span className="num text-sm">{funds?.available == null ? "—" : fmtMoney(funds.available)}</span>
              </Link>
              <AccountMenu />
            </div>
          </div>
        </div>
      </header>
      <div className="flex items-center justify-between px-4 pt-3 text-xs text-muted-foreground sm:hidden">
        <span>Paper trading · NSE</span>
        <LivePriceBadge />
      </div>
      <nav aria-label="Mobile navigation" className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-border bg-surface pb-[env(safe-area-inset-bottom)] text-[11px] font-medium text-muted-foreground lg:hidden">
        {links.slice(0, 4).map(({ to, label, mobile, icon: Icon }) => (
          <NavLink key={to} to={to} end={to === ROUTES.dashboard}
            className="flex h-16 flex-col items-center justify-center gap-1 aria-[current=page]:text-accent">
            <Icon size={20} />{mobile || label}
          </NavLink>
        ))}
        <DropdownMenu>
          <DropdownMenuTrigger className="flex flex-col items-center justify-center gap-1 data-[active=true]:text-accent"
            data-active={more.some(link => link.to === pathname)}>
            <Ellipsis size={20} />More
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="end" className="w-44">
            {more.map(({ to, label }) => (
              <DropdownMenuItem key={to} asChild className="h-11"><Link to={to}>{label}</Link></DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </nav>
    </>
  );
}
