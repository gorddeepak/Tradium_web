import { getHoldings } from "@/services/api";
import { useLiveRows } from "./useLiveRows";

export function useHoldings() {
  const { data, loading, error, refresh } = useLiveRows(getHoldings);
  return { holdings: data, loading, error, refresh };
}
