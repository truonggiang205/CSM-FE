import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { RotateCcw } from "lucide-react";
import { comboApi } from "../../../api/comboApi";
import { inventoryApi } from "../../../api/inventoryApi";
import type { Order } from "../../../api/orderApi";
import { productApi } from "../../../api/productApi";
import { Button } from "../../../components/ui/Button";
import { useActiveBranchId } from "../../../hooks/useActiveBranchId";
import { useCartStore } from "../../../store/useCartStore";
import { toast } from "../../../store/useToastStore";
import { planReorder } from "../utils/reorder";

/** Thêm lại các món của đơn cũ vào giỏ theo giá và tồn kho hiện tại. */
export function ReorderButton({ order, className }: { order: Order; className?: string }) {
  const queryClient = useQueryClient();
  const branchId = useActiveBranchId();
  const [isAdding, setIsAdding] = useState(false);

  const handleReorder = async () => {
    setIsAdding(true);
    try {
      const [products, combos, inventory] = await Promise.all([
        queryClient.fetchQuery({ queryKey: ["products"], queryFn: () => productApi.getProducts(), staleTime: 60_000 }),
        order.items.some((i) => i.item_type === "COMBO") ? comboApi.getPublicCombos() : [],
        inventoryApi.getInventoryByBranch(branchId),
      ]);
      // getProducts trả [] khi lỗi mạng: đừng báo nhầm là món đã ngừng bán
      if (products.length === 0) throw new Error("Không tải được sản phẩm");

      const stockMap = new Map(inventory.map((row) => [row.product_id, row.available]));
      const cart = useCartStore.getState();
      const plan = planReorder(order.items, { products, combos, stockMap }, cart.items);
      plan.products.forEach(({ product, quantity }) => cart.addItem(product, quantity));
      plan.combos.forEach(({ combo, maxStock, quantity }) => cart.addCombo(combo, maxStock, quantity));

      const added = plan.products.length + plan.combos.length;
      const notes = [
        plan.missing.length > 0 && `Hết hàng, ngừng bán hoặc giỏ đã đủ số lượng còn lại: ${plan.missing.join(", ")}.`,
        plan.reduced.length > 0 && `Chỉ thêm được một phần: ${plan.reduced.join(", ")}.`,
      ].filter(Boolean);
      if (added === 0) toast.error(["Chưa thêm được món nào.", ...notes].join(" "), 7000);
      else if (notes.length > 0) toast.info([`Đã thêm ${added} món vào giỏ.`, ...notes].join(" "), 7000);
      else toast.success(`Đã thêm ${added} món vào giỏ theo giá hiện tại`);
    } catch {
      toast.error("Chưa thêm lại được đơn này vào giỏ. Vui lòng thử lại.");
    } finally {
      setIsAdding(false);
    }
  };

  return (
    <Button variant="outline" size="sm" disabled={isAdding || !branchId} onClick={handleReorder} className={className}>
      <RotateCcw className="w-3.5 h-3.5 mr-1.5" />
      {isAdding ? "Đang thêm..." : "Mua lại"}
    </Button>
  );
}
