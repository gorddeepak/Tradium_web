import { useEffect } from "react";
import { Outlet, useLocation } from "react-router-dom";

import TopBar from "@/features/dashboard/components/TopBar";
import SiteFooter from "@/features/dashboard/components/SiteFooter";
import { Sheet, SheetContent, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import AssistantPanel from "@/features/assistant/components/AssistantPanel";
import { AssistantProvider, useAssistant } from "@/features/assistant/AssistantContext";
import { QuoteProvider } from "@/features/dashboard/quotes/QuoteContext";

function DashboardContent() {
  const { isOpen, setIsOpen } = useAssistant();
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  return (
    <QuoteProvider>
      <div className="app-shell flex min-h-screen flex-col pb-[calc(4rem+env(safe-area-inset-bottom))] lg:pb-0 bg-background text-foreground">
        <TopBar onOpenAssistant={() => setIsOpen(true)} />
        <div className="flex-1">
          <Outlet />
        </div>
        <SiteFooter />

        <Sheet open={isOpen} onOpenChange={setIsOpen}>
          <SheetContent side="right" showCloseButton={false} className="p-0 data-[side=right]:h-dvh data-[side=right]:w-full data-[side=right]:sm:max-w-[440px]">
            <SheetTitle className="sr-only">Nova AI</SheetTitle>
            <SheetDescription className="sr-only">Read-only portfolio assistant</SheetDescription>
            <AssistantPanel />
          </SheetContent>
        </Sheet>
      </div>
    </QuoteProvider>
  );
}

export default function Dashboard() {
  return <AssistantProvider><DashboardContent /></AssistantProvider>;
}
