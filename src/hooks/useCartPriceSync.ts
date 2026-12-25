import { useEffect } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";
import { productApi } from "../api/productApi";
import { comboApi } from "../api/comboApi";
import { useCartStore } from "../store/useCartStore";

/**
 * Giữ giá món trong giỏ khớp với giá admin đang bán. Giỏ lưu trên máy khách nên có thể đã cũ nhiều ngày.
 * Món nào chưa lấy được giá mới thì giữ giá cũ; server vẫn kiểm tra tổng tiền lúc đặt hàng.
 */
export function useCartPriceSync() {
  const items = useCartStore((s) => s.items);
  const syncPrices = useCartStore((s) => s.syncPrices);
  const productIds = items.filter((i) => i.itemType !== "COMBO").map((i) => i.product.id);
  const hasCombos = items.some((i) => i.itemType === "COMBO");

  const productPrices = useQueries({
    queries: productIds.map((id) => ({
      queryKey: ["cart-price", id],
      queryFn: () => productApi.getProductById(id),
      staleTime: 15_000,
      refetchInterval: 60_000,
    })),
    combine: (results) =>
      Object.fromEntries(results.flatMap(({ data }) => (data && data.price > 0 ? [[data.id, { price: data.price }]] : []))),
  });
  const { data: combos } = useQuery({
    queryKey: ["combos", "public"],
    queryFn: comboApi.getPublicCombos,
    enabled: hasCombos,
    staleTime: 15_000,
    refetchInterval: 30_000,
  });

  useEffect(() => {
    const comboPrices = Object.fromEntries(
      (combos || []).map((c) => [
        `combo-${c.id}`,
        { price: Number(c.original_price) || Number(c.combo_price), discountPrice: Number(c.combo_price) },
      ]),
    );
    syncPrices({ ...productPrices, ...comboPrices });
  }, [productPrices, combos, items, syncPrices]);
}
