import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";

// Number of seller packages waiting for confirmation.
// Refreshed every minute (paused while the tab is hidden), and the orders
// dashboard refreshes it right after a status change.
export function usePendingOrdersCount(): number {
  const { data } = useQuery({
    queryKey: ["orders-pending-count"],
    queryFn: () => apiClient("/orders/pending-count"),
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
    staleTime: 0,
    retry: 1,
  });

  return Number(data?.data?.pending ?? 0);
}
