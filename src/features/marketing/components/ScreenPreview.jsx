import { useState } from "react";
import { Maximize2, ZoomIn, ZoomOut } from "lucide-react";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

export function ScreenPreview({ img, label, alt, hero = false }) {
  const [zoom, setZoom] = useState(false);
  return (
    <Dialog onOpenChange={() => setZoom(false)}>
      <DialogTrigger aria-label={`Enlarge ${label} preview`}
        className={`group relative block w-full overflow-hidden bg-white text-left focus-visible:ring-2 focus-visible:ring-accent ${hero ? "rounded-xl sm:rounded-[1.15rem]" : "rounded-xl border border-border shadow-sm"}`}>
        <img src={img} alt={alt} loading={hero ? "eager" : "lazy"} fetchPriority={hero ? "high" : "auto"}
          className={hero ? "aspect-[1910/1823] w-full" : "aspect-[1.27] w-full object-contain"} />
        <span className="absolute right-3 bottom-3 rounded-md border border-border bg-white p-2 text-black shadow-sm transition-colors group-hover:bg-black group-hover:text-white">
          <Maximize2 size={16} />
        </span>
      </DialogTrigger>
      <DialogContent aria-describedby={undefined} className="flex max-h-[90dvh] flex-col gap-0 overflow-hidden p-0! sm:max-w-[min(94vw,1280px)]">
        <div className="flex items-center justify-between border-b py-3 pr-16 pl-4">
          <DialogTitle>{label}</DialogTitle>
          <button onClick={() => setZoom(!zoom)} className="flex items-center gap-2 p-2 text-xs font-semibold">
            {zoom ? <ZoomOut size={16} /> : <ZoomIn size={16} />}{zoom ? "Fit" : "Zoom in"}
          </button>
        </div>
        <div className="overflow-auto overscroll-contain" tabIndex={0}>
          <img src={img} alt={alt} className={zoom ? "max-w-none" : "w-full"} />
        </div>
      </DialogContent>
    </Dialog>
  );
}
