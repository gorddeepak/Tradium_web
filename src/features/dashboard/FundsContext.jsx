import { createContext, useContext, useMemo } from "react";
import { useApiData } from "./hooks/useApiData";
import { getFunds } from "@/services/api";

/* One shared funds state for the whole dashboard — a trade updates every corner. */
const FundsContext = createContext();

export const FundsProvider = ({ children }) => {
  const { data: funds, setData: setFunds, loading, error, refresh } = useApiData(getFunds, null, 30000);
  const value = useMemo(() => ({ funds, setFunds, loading, error, refresh }), [funds, setFunds, loading, error, refresh]);
  return <FundsContext.Provider value={value}>{children}</FundsContext.Provider>;
};

export const useFunds = () => useContext(FundsContext);
