import { useRef } from "react";
import { Search, X } from "lucide-react";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { Button } from "@/components/ui/button";
import { RangePills } from "@/utils/tradiumUtils";

export function TableSearch({ query, onChange, label = "Filter by symbol or name" }) {
  const input = useRef(null);
  function clear() {
    onChange("");
    input.current?.focus();
  }

  return (
    <InputGroup className="h-11 min-w-0 flex-1 bg-surface shadow-xs sm:h-9 sm:max-w-72">
      <InputGroupInput ref={input} value={query} aria-label={label} placeholder={label}
        className="min-w-0 placeholder:text-[13px] md:text-[13px]"
        onChange={event => onChange(event.target.value)}
        onKeyDown={event => {
          if (event.key === "Escape" && query && !event.nativeEvent.isComposing) clear();
        }} />
      <InputGroupAddon><Search /></InputGroupAddon>
      {query && (
        <InputGroupAddon align="inline-end">
          <InputGroupButton size="icon-sm" aria-label="Clear search" onClick={clear}
            className="max-sm:size-9 motion-safe:animate-in motion-safe:fade-in duration-150">
            <X />
          </InputGroupButton>
        </InputGroupAddon>
      )}
    </InputGroup>
  );
}

export function NoMatches({ onReset }) {
  return (
    <div className="flex flex-col items-center gap-3">
      <p role="status">No results match your filters.</p>
      <Button size="sm" variant="outline" onClick={onReset}>Clear filters</Button>
    </div>
  );
}

export function FilterToolbar({ query, onQueryChange, filter, onFilterChange }) {
  return (
    <div className="animate-entry mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between [animation-delay:100ms]">
      <div className="flex sm:w-72">
        <TableSearch query={query} onChange={onQueryChange} />
      </div>
      <div className="flex">
        <RangePills values={["all", "gainers", "losers"]} active={filter} onChange={onFilterChange} capitalize />
      </div>
    </div>
  );
}
