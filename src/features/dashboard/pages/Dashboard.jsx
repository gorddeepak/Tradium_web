import { Outlet } from "react-router-dom";

import TopBar from "@/features/dashboard/components/TopBar";
import SiteFooter from "@/features/dashboard/components/SiteFooter";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import AssistantPanel from "@/features/assistant/components/AssistantPanel";
import { AssistantProvider, useAssistant } from "@/features/assistant/AssistantContext";
import { QuoteProvider } from "@/features/dashboard/quotes/QuoteContext";

function DashboardContent() {
  const { isOpen, setIsOpen } = useAssistant();

  return (
    <QuoteProvider>
      <div className="flex min-h-screen flex-col bg-background text-foreground">
        <TopBar onOpenAssistant={() => setIsOpen(true)} />
        <div className="flex-1">
          <Outlet />
        </div>
        <SiteFooter />

        <Sheet open={isOpen} onOpenChange={setIsOpen}>
          <SheetContent side="right" showCloseButton={false} className="w-full p-0 sm:max-w-[440px]">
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
