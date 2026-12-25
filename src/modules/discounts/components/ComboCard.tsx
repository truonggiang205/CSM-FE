import React from "react";
import { Link } from "react-router-dom";
import { Package, Plus, ShoppingCart, AlertCircle, ChevronRight } from "lucide-react";
import { Combo } from "../../../api/comboApi";
import { Product } from "../../../types/product";
import { Button } from "../../../components/ui/Button";
import { ProductImage } from "../../../components/ui/ProductImage";
import { resolveAssetUrl } from "../../../lib/assetUrl";
import { useBranchStore } from "../../../store/useBranchStore";

interface ComboCardProps {
  combo: Combo;
  products: Product[];
  stockMap: Map<string, number>;
  branchName?: string;
  onBuyCombo: (combo: Combo, maxComboStock: number, e: React.MouseEvent) => void;
}

/** Gắn tên, ảnh, giá hiện tại của sản phẩm vào từng món trước khi đưa combo vào giỏ. */
export function enrichCombo(combo: Combo, products: Product[]): Combo {
  return {
    ...combo,
    items: (combo.items || []).map((ci) => {
      const found = products.find((p) => p.id === ci.product_id);
      return {
        ...ci,
        product_name: found?.name || ci.product_name || ci.product_id,
        product_image: found?.images?.[0] || ci.product_image || null,
        original_price: Number(found?.price || ci.original_price || 0),
      };
    }),
  };
}

export function resolveComboMetrics(
  combo: Combo,
  products: Product[],
  stockMap: Map<string, number>
) {
  const resolvedItems = (combo.items || []).map((ci) => {
    const found = products.find((p) => p.id === ci.product_id);
    const unitPrice = Number(found?.price ?? ci.original_price ?? 0);
    // Chi nhánh không có dòng tồn kho cho món này nghĩa là hết hàng (không còn giả định 50 cái).
    const stock = stockMap.get(ci.product_id) ?? (stockMap.size > 0 ? 0 : (found?.stock ?? 0));
    const requiredQty = Math.max(1, Number(ci.quantity) || 1);
    return {
      ...ci,
      name: found?.name || ci.product_name || ci.product_id,
      image: found?.images?.[0] || ci.product_image || undefined,
      unitPrice,
      stock,
      requiredQty,
    };
  });

  const originalTotal =
    Number(combo.original_price) > 0
      ? Number(combo.original_price)
      : resolvedItems.reduce((sum, item) => sum + item.unitPrice * item.requiredQty, 0);

  const comboPrice = Number(combo.combo_price);
  const savings = Math.max(0, originalTotal - comboPrice);
  const discountPercent =
    originalTotal > 0 ? Math.round((savings / originalTotal) * 100) : 0;

  const outOfStockItems = resolvedItems.filter((item) => item.stock < item.requiredQty);
  const isOutOfStock = outOfStockItems.length > 0;

  const maxComboFromStock =
    resolvedItems.length > 0
      ? Math.min(...resolvedItems.map((i) => Math.floor(i.stock / i.requiredQty)))
      : 0;
  const remainingQuota =
    combo.max_quantity !== null && combo.max_quantity !== undefined
      ? Math.max(0, Number(combo.max_quantity) - Number(combo.sold_count || 0))
      : 99;
  // Hết suất ưu đãi toàn chuỗi (khác với hết hàng tại chi nhánh)
  const isSoldOut =
    Boolean(combo.is_sold_out) ||
    (combo.max_quantity !== null && combo.max_quantity !== undefined && remainingQuota <= 0);
  const maxComboStock = isSoldOut ? 0 : Math.max(0, Math.min(maxComboFromStock, remainingQuota));

  return {
    resolvedItems,
    originalTotal,
    comboPrice,
    savings,
    discountPercent,
    outOfStockItems,
    isOutOfStock,
    isSoldOut,
    remainingQuota,
    maxComboStock,
  };
}

export function ComboCard({
  combo,
  products,
  stockMap,
  branchName,
  onBuyCombo,
}: ComboCardProps) {
  const {
    resolvedItems,
    originalTotal,
    comboPrice,
    savings,
    discountPercent,
    outOfStockItems,
    isOutOfStock,
    isSoldOut,
    remainingQuota,
    maxComboStock,
  } = resolveComboMetrics(combo, products, stockMap);
  const openBranchPicker = useBranchStore((s) => s.openModal);
  const detailPath = `/combos/${combo.id}`;

  const formatCurrency = (amount: number) =>
    new Intl.NumberFormat("vi-VN", {
      style: "currency",
      currency: "VND",
    }).format(amount);

  const totalQuota =
    combo.max_quantity !== null && combo.max_quantity !== undefined
      ? Math.max(0, Number(combo.max_quantity))
      : 0;
  const hasQuotaLimit = totalQuota > 0;
  const soldCount = hasQuotaLimit
    ? Math.min(totalQuota, Math.max(0, Number(combo.sold_count || 0)))
    : 0;
  const soldPercent = hasQuotaLimit
    ? Math.min(100, Math.round((soldCount / totalQuota) * 100))
    : 0;

  return (
    <div
      className={`bg-surface rounded-3xl border shadow-card transition-all duration-300 p-6 flex flex-col relative overflow-hidden h-full ${
        isSoldOut ? "border-border/60" : "border-border/80 hover:border-primary/40 hover:shadow-card-hover"
      }`}
      aria-label={isSoldOut ? `${combo.name} (đã hết suất)` : undefined}
    >
      {/* Ruy băng "Đã hết suất": combo vẫn hiện tới hết thời gian chương trình nhưng không mua được */}
      {isSoldOut && (
        <div className="absolute top-5 -right-12 z-20 rotate-45 bg-danger text-white text-[11px] font-black uppercase tracking-wide py-1 w-44 text-center shadow-md">
          Đã hết suất
        </div>
      )}

      <div className={`flex-1 flex flex-col ${isSoldOut ? "opacity-55 grayscale-[60%]" : ""}`}>
        {/* Tên combo chiếm trọn hàng để không bị cắt, nhãn tiết kiệm nằm ngay bên dưới */}
        <div className="space-y-1.5 mb-4 min-h-[52px]">
          <h3
            className={`text-lg font-black text-foreground line-clamp-2 ${isSoldOut ? "pr-14" : ""}`}
            title={combo.name}
          >
            <Link to={detailPath} className="hover:text-primary transition-colors">
              {combo.name}
            </Link>
          </h3>
          {savings > 0 && (
            <span className="inline-block text-[10px] font-extrabold px-2.5 py-0.5 rounded-full border shadow-2xs bg-amber-100 text-amber-800 border-amber-300 whitespace-nowrap">
              TIẾT KIỆM {formatCurrency(savings)}
              {discountPercent > 0 ? ` (-${discountPercent}%)` : ""}
            </span>
          )}
          {combo.description && (
            <p className="text-xs text-muted leading-relaxed line-clamp-2">
              {combo.description}
            </p>
          )}
        </div>

        {/* Visual Packaging (co giãn đều nhau trên cùng hàng) */}
        <Link
          to={detailPath}
          aria-label={`Xem chi tiết ${combo.name}`}
          className="flex-1 flex flex-col justify-center relative py-5 my-1 bg-gradient-to-b from-surface-soft/60 via-primary-tint/20 to-surface-soft/60 rounded-3xl border border-border/60 p-4 min-h-[210px] hover:border-primary/40 transition-colors"
        >
          <div className="w-14 h-14 rounded-2xl bg-white shadow-md border-2 border-primary/30 mx-auto flex flex-col items-center justify-center text-primary relative z-10 overflow-hidden shrink-0">
            {combo.image_url ? (
              <img src={resolveAssetUrl(combo.image_url)} alt={combo.name} className="w-full h-full object-cover" />
            ) : (
              <>
                <Package className="w-6 h-6 stroke-[2.2]" />
                <span className="text-[8px] font-black uppercase tracking-wider text-primary-dark mt-0.5">
                  Combo
                </span>
              </>
            )}
          </div>

          <div className="flex items-stretch justify-center flex-wrap gap-2 mt-2 pt-2.5 pl-2.5 pr-1.5 pb-1 relative z-10 max-h-56 overflow-y-auto">
            {resolvedItems.map((item, itemIdx) => {
              const itemOutOfStock = item.stock < item.requiredQty;
              return (
                // Gộp dấu "+" với món phía sau để khi xuống dòng dấu cộng không bị treo ở cuối dòng
                <div
                  key={`${item.product_id}-${itemIdx}`}
                  className="flex items-center gap-2 flex-1 min-w-[80px] max-w-[140px]"
                >
                  {itemIdx > 0 && (
                    <div className="flex items-center justify-center text-primary font-black shrink-0">
                      <Plus className="w-3.5 h-3.5" />
                    </div>
                  )}
                  <div className="flex-1 min-w-0 flex flex-col items-center text-center p-2 rounded-2xl bg-surface/90 border border-border/80 shadow-2xs relative">
                    <div className="w-11 h-11 rounded-xl overflow-hidden bg-surface-soft border border-border/60 mb-1.5 relative">
                      <ProductImage
                        src={item.image}
                        alt={item.name}
                        productName={item.name}
                        className="w-full h-full object-cover"
                        iconClassName="w-4 h-4 text-primary"
                        loading="lazy"
                      />
                      {itemOutOfStock && (
                        <div className="absolute inset-0 bg-black/60 flex items-center justify-center">
                          <span className="text-[9px] font-black text-white">Hết</span>
                        </div>
                      )}
                    </div>
                    <span
                      className="text-[11px] font-bold text-foreground line-clamp-1 w-full truncate"
                      title={item.name}
                    >
                      {item.name}
                    </span>
                    <span className="text-[10px] text-muted font-medium mt-0.5">
                      {item.requiredQty > 1 ? `x${item.requiredQty} · ` : ""}
                      {formatCurrency(item.unitPrice)}
                    </span>
                    <span className="absolute -top-1.5 -left-1.5 w-4 h-4 rounded-full bg-primary text-white text-[9px] font-black flex items-center justify-center shadow-xs">
                      {item.requiredQty}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </Link>

        {/* Thanh tiến độ số suất (hiển thị với combo có giới hạn số suất) */}
        {hasQuotaLimit && (
          <div className="mt-3 space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-semibold">
              <span className="text-muted">
                Đã bán {soldCount} / {totalQuota} suất
              </span>
              <span
                className={
                  isSoldOut ? "text-danger-dark font-bold" : isOutOfStock ? "text-muted" : "text-primary-dark"
                }
              >
                {isSoldOut
                  ? "Đã hết suất"
                  : `Còn ${remainingQuota} suất${isOutOfStock ? " trên toàn chuỗi" : ""}`}
              </span>
            </div>
            <div className="w-full h-2 rounded-full bg-surface-soft border border-border/60 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  isSoldOut
                    ? "bg-danger"
                    : isOutOfStock
                      ? "bg-slate-300"
                      : "bg-gradient-to-r from-amber-500 to-primary"
                }`}
                style={{ width: `${soldPercent}%` }}
              />
            </div>
          </div>
        )}

        {/* Stock Warning */}
        {isSoldOut ? (
          <div className="mt-3 p-2.5 rounded-2xl bg-surface-soft border border-border text-muted text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>
              Combo đã bán hết {combo.max_quantity} suất ưu đãi. Bạn vẫn có thể mua lẻ từng món với giá thường.
            </span>
          </div>
        ) : isOutOfStock && (
          <div className="mt-3 p-2.5 rounded-2xl bg-danger-pastel/70 border border-danger/30 text-danger-dark text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-danger" />
            <span>
              Combo này tạm hết tại {branchName || "chi nhánh này"}.{" "}
              <button
                type="button"
                onClick={() => openBranchPicker()}
                className="font-bold underline underline-offset-2 hover:text-danger cursor-pointer"
              >
                Đổi sang chi nhánh khác
              </button>
            </span>
          </div>
        )}
      </div>

      {/* Pricing & CTA */}
      <div className="pt-4 border-t border-border/60 mt-4 space-y-3">
        <div className="flex items-end justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs text-muted line-through font-mono">
              {formatCurrency(originalTotal)}
            </div>
            <div className="text-xl font-black text-rose-600 font-mono mt-0.5">
              {formatCurrency(comboPrice)}
            </div>
          </div>
          <Link
            to={detailPath}
            className="inline-flex items-center gap-0.5 text-xs font-bold text-primary-dark hover:text-primary hover:underline underline-offset-2 shrink-0 py-1"
          >
            <span>Xem chi tiết</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <Button
          disabled={isSoldOut || isOutOfStock || maxComboStock <= 0}
          onClick={(e) => onBuyCombo(combo, maxComboStock, e)}
          className="w-full rounded-2xl text-xs font-bold gap-1.5 shadow-sm px-4 h-10 cursor-pointer"
          aria-label={`Thêm ${combo.name} vào giỏ`}
        >
          <ShoppingCart className="w-4 h-4" />
          <span>{isSoldOut ? "Đã hết suất" : isOutOfStock ? "Tạm hết hàng" : "Thêm Combo Vào Giỏ"}</span>
        </Button>
      </div>
    </div>
  );
}
