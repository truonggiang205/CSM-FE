import type { Combo } from "../../../api/comboApi";
import type { OrderItem } from "../../../api/orderApi";
import type { CartItem } from "../../../store/useCartStore";
import type { Product } from "../../../types/product";
import { enrichCombo, resolveComboMetrics } from "../../discounts/components/ComboCard";

export interface ReorderPlan {
  products: Array<{ product: Product; quantity: number }>;
  combos: Array<{ combo: Combo; maxStock: number; quantity: number }>;
  /** Tên các món không thêm được, hoặc chỉ thêm được một phần */
  missing: string[];
  reduced: string[];
}

/**
 * Chọn những món của đơn cũ còn mua được ở chi nhánh hiện tại, tính cả số đã có sẵn trong giỏ.
 * Giá lấy theo hiện tại, không lấy giá lúc đặt đơn cũ.
 */
export function planReorder(
  orderItems: OrderItem[],
  catalog: { products: Product[]; combos: Combo[]; stockMap: Map<string, number> },
  cart: CartItem[],
): ReorderPlan {
  const plan: ReorderPlan = { products: [], combos: [], missing: [], reduced: [] };
  const inCart = (cartId: string) => cart.find((i) => i.product.id === cartId)?.quantity ?? 0;
  // Trả về số lượng thêm được và ghi lại món thiếu
  const take = (item: OrderItem, available: number) => {
    const quantity = Math.min(item.quantity, Math.max(0, available));
    if (quantity === 0) plan.missing.push(item.product_name_snapshot);
    else if (quantity < item.quantity) plan.reduced.push(item.product_name_snapshot);
    return quantity;
  };

  for (const item of orderItems) {
    if (item.item_type === "COMBO") {
      const combo = catalog.combos.find((c) => c.id === item.combo_id);
      const maxStock = combo ? resolveComboMetrics(combo, catalog.products, catalog.stockMap).maxComboStock : 0;
      const quantity = take(item, maxStock - inCart(`combo-${item.combo_id}`));
      if (combo && quantity > 0) plan.combos.push({ combo: enrichCombo(combo, catalog.products), maxStock, quantity });
    } else {
      const product = catalog.products.find((p) => p.id === item.product_id);
      const stock = product ? (catalog.stockMap.get(product.id) ?? 0) : 0;
      const quantity = take(item, stock - inCart(item.product_id));
      if (product && quantity > 0) plan.products.push({ product, quantity });
    }
  }
  return plan;
}
