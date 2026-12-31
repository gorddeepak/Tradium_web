import { MAX_QUANTITY, parseQuantity } from "@/utils/tradeInput";
import { Minus, Plus } from "lucide-react";
import { InputGroup, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";

export function QuantityInput({ value, onChange }) {
  const qty = parseQuantity(value);
  const invalid = value !== "" && qty === null;
  function step(delta) {
    const next = (qty ?? 0) + delta;
    if (!invalid && next >= 1 && next <= MAX_QUANTITY) onChange(String(next));
  }

  return (
    <InputGroup className="h-11 sm:h-9">
      <InputGroupButton size="icon-sm" aria-label="Decrease quantity" disabled={qty == null || qty <= 1}
        onClick={() => step(-1)}><Minus /></InputGroupButton>
      <InputGroupInput id="qty" inputMode="numeric" className="num px-0 text-center"
        value={value} aria-invalid={!qty}
        onChange={event => onChange(event.target.value)}
        onKeyDown={event => {
          if (event.key === "ArrowUp" || event.key === "ArrowDown") {
            event.preventDefault();
            step(event.key === "ArrowUp" ? 1 : -1);
          }
        }} />
      <InputGroupButton size="icon-sm" aria-label="Increase quantity" disabled={invalid || qty === MAX_QUANTITY}
        onClick={() => step(1)}><Plus /></InputGroupButton>
    </InputGroup>
  );
}
