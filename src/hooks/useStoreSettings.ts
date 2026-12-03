import { useQuery } from "@tanstack/react-query";
import { DEFAULT_STORE_SETTINGS, settingsApi, StoreSettings } from "../api/settingsApi";

export const STORE_SETTINGS_QUERY_KEY = ["store-settings"] as const;

/**
 * Cấu hình cửa hàng dùng chung (phí ship, mốc freeship, phương thức thanh toán, liên hệ).
 * Luôn trả về một object đầy đủ: khi Backend chưa sẵn sàng thì dùng giá trị mặc định.
 */
export function useStoreSettings(): { settings: StoreSettings; isLoading: boolean; isError: boolean } {
  const q = useQuery({
    queryKey: STORE_SETTINGS_QUERY_KEY,
    queryFn: settingsApi.get,
    staleTime: 60_000,
    retry: 1,
  });
  return { settings: q.data ?? DEFAULT_STORE_SETTINGS, isLoading: q.isLoading, isError: q.isError };
}
