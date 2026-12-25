import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { flashSaleApi, formatFlashSaleDiscount } from "../api/flashSaleApi";
import type { Product } from "../types/product";

/** Gắn giá và số suất Giờ Vàng đang chạy vào danh sách sản phẩm. */
export function useProductsWithFlashSale(products: Product[]): Product[] {
  const { data: flashSaleData } = useQuery({
    queryKey: ["active-flash-sale"],
    queryFn: flashSaleApi.getActiveOrUpcoming,
    refetchInterval: 30000,
  });

  const activeFlashSaleMap = useMemo(() => {
    const map = new Map<
      string,
      {
        salePrice: number;
        soldCount: number;
        quantityLimit: number;
        isSoldOut: boolean;
        endTime?: string;
        discountLabel: string;
      }
    >();
    if (flashSaleData?.status === "ACTIVE" && flashSaleData.items) {
      for (const item of flashSaleData.items) {
        const sale = Number(item.sale_price);
        const sold = Number(item.sold_count) || 0;
        const limit = Number(item.quantity_limit) || 0;
        const isSoldOut = limit > 0 && sold >= limit;
        if (sale > 0) {
          map.set(String(item.product_id), {
            salePrice: sale,
            soldCount: sold,
            quantityLimit: limit,
            isSoldOut,
            discountLabel: formatFlashSaleDiscount(item),
            endTime: flashSaleData.endDateTime || flashSaleData.endTime || flashSaleData.campaign?.end_time,
          });
        }
      }
    }
    return map;
  }, [flashSaleData]);

  return useMemo(() => {
    if (activeFlashSaleMap.size === 0) return products;
    return products.map((product) => {
      const fs = activeFlashSaleMap.get(String(product.id));
      if (fs) {
        if (!fs.isSoldOut && fs.salePrice > 0 && fs.salePrice < product.price) {
          return {
            ...product,
            discountPrice: fs.salePrice,
            flashSaleMeta: {
              soldCount: fs.soldCount,
              quantityLimit: fs.quantityLimit,
              endTime: fs.endTime,
              isSoldOut: false,
              discountLabel: fs.discountLabel,
            },
          };
        }
        return {
          ...product,
          discountPrice: undefined,
          flashSaleMeta: {
            soldCount: fs.soldCount,
            quantityLimit: fs.quantityLimit,
            endTime: fs.endTime,
            isSoldOut: true,
          },
        };
      }
      return product;
    });
  }, [products, activeFlashSaleMap]);
}
