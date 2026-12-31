import { getPositions } from "@/services/api";
import { useLiveRows } from "./useLiveRows";

export function usePositions() {
  const { data, loading, error, refresh } = useLiveRows(getPositions);
  return { positions: data, loading, error, refresh };
}
