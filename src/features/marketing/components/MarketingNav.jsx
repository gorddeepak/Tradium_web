import { BrandLogo } from "@/components/BrandLogo";
import { Menu, X } from "lucide-react";
import { useEffect, useState } from "react";

import { CtaLink } from "@/features/marketing/components/CtaLink";
import { ROUTES } from "@/pages/routes/routes";

/* In-page anchors, so nothing in the nav sends a first-time visitor into a
   protected route (which would flash a spinner and bounce them to /login). */
const links = [
  { label: "Features", href: "#whats-built" },
  { label: "Nova", href: "#nova" },
  { label: "Product tour", href: "#screens" },
  { label: "FAQ", href: "#faq" },
];

/* Fixed navigation fades in its background after the hero scrolls. */
export function MarketingNav() {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 16);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header onKeyDown={event => { if (event.key === "Escape") setOpen(false); }}
      className={
        "fixed inset-x-0 top-0 z-50 border-b transition-colors duration-300 " +
        (scrolled || open
          ? "border-border bg-background/85 backdrop-blur-md"
          : "border-transparent bg-transparent")
      }
    >
      <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between px-6 lg:px-24">
        <BrandLogo onClick={() => setOpen(false)} />
        <nav id="marketing-links" className={`${open ? "flex" : "hidden"} absolute inset-x-0 top-full flex-col gap-5 border-b bg-background p-6 text-sm font-medium text-muted-foreground md:static md:flex md:flex-row md:gap-8 md:border-none md:bg-transparent md:p-0`}>
          {links.map((l) => (
            <a onClick={() => setOpen(false)} key={l.label} href={l.href} className="story-link transition-colors hover:text-foreground">
              {l.label}
            </a>
          ))}
          <CtaLink to={ROUTES.signup} size="sm" className="self-start sm:hidden">Open account</CtaLink>
        </nav>

        <div className="flex items-center gap-3">
          <CtaLink to={ROUTES.login} variant="outline" size="sm">
            Log in
          </CtaLink>
          <CtaLink to={ROUTES.signup} size="sm" className="hidden sm:inline-flex">
            Open account
          </CtaLink>
          <button className="p-2 md:hidden" aria-label="Navigation menu" aria-expanded={open}
            aria-controls="marketing-links" onClick={() => setOpen(!open)}>
            {open ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </div>
    </header>
  );
}
