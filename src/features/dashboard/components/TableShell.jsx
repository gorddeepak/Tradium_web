import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { TablePagination } from "./TablePagination";

// Keep the same cells and action handlers when the table switches to compact rows.
export function FinancialRow({ children, label, ...props }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <tr {...props} data-expanded={expanded}>
      {children}
      <td className="row-toggle">
        <button aria-expanded={expanded} aria-label={`Details for ${label}`}
          onClick={() => setExpanded(!expanded)}
          className="flex min-h-10 items-center gap-1 text-xs font-medium text-accent">
          {expanded ? "Less" : "Details"} <ChevronDown size={15} className={`motion-safe:transition-transform duration-150 ${expanded ? "rotate-180" : ""}`} />
        </button>
      </td>
    </tr>
  );
}

export function TableShell({ header, rows, empty, page, totalPages, onPageChange, containerRef, children }) {
  return (
    <div ref={containerRef} className="finance-table animate-entry overflow-hidden rounded-xl border border-border bg-surface shadow-xs">
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left">
          <thead>{header}</thead>
          <tbody className="num divide-y divide-border text-[13px]">{children}</tbody>
        </table>
      </div>
      {rows.length === 0 && (
        <div className="px-4 py-10 text-center text-sm text-muted-foreground">
          {empty || "No holdings yet."}
        </div>
      )}
      {page !== undefined && (
        <TablePagination page={page} totalPages={totalPages} onPageChange={onPageChange} />
      )}
    </div>
  );
}
