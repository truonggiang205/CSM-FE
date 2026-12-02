import { QueryClient } from "@tanstack/react-query";

/** QueryClient dùng chung toàn app (tách riêng để xoá cache khi đăng xuất) */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: false,
      refetchOnWindowFocus: false,
    },
  },
});
