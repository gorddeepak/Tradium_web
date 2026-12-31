import { useEffect, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

export function CopyButton({ text, label }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error("Clipboard unavailable. Select and copy the text manually.");
    }
  }

  return (
    <Button type="button" variant="ghost" size="icon-sm" onClick={copy}
      className="text-muted-foreground max-sm:size-10" title={label} aria-label={label}>
      {copied ? <Check className="text-positive" /> : <Copy />}
      <span className="sr-only" role="status">{copied ? "Copied" : ""}</span>
    </Button>
  );
}
