import { getOrders } from "@/services/api";
import { useApiData } from "./useApiData";

export function useOrders() {
  const { data: orders, loading, error, refresh } = useApiData(getOrders, [], 30000);
  return { orders, loading, error, refresh };
}
