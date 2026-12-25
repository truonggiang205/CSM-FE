import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { inventoryApi } from "../api/inventoryApi";
import { useActiveBranchId } from "./useActiveBranchId";

/** Số hàng còn bán được của từng sản phẩm tại chi nhánh đang xem (tra theo mã sản phẩm hoặc SKU). */
export function useBranchStockMap(): Map<string, number> {
  const activeBranchId = useActiveBranchId();
  const { data: branchInventory = [] } = useQuery({
    queryKey: ["inventory", "branch", activeBranchId],
    queryFn: () => inventoryApi.getInventoryByBranch(activeBranchId),
    enabled: !!activeBranchId,
  });

  return useMemo(() => {
    const map = new Map<string, number>();
    branchInventory.forEach((item) => {
      const avail = item.available ?? Math.max(0, (Number(item.quantity) || 0) - (Number(item.reserved_quantity) || 0));
      if (item.product_id) map.set(String(item.product_id), avail);
      if (item.sku) map.set(String(item.sku), avail);
    });
    return map;
  }, [branchInventory]);
}
