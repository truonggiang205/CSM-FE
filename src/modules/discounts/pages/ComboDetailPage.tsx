import { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQueries, useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  CalendarClock,
  Check,
  ChevronRight,
  MapPin,
  Minus,
  Package,
  Plus,
  RotateCcw,
  ShoppingCart,
  Store,
  Zap,
} from "lucide-react";
import { comboApi } from "../../../api/comboApi";
import { inventoryApi } from "../../../api/inventoryApi";
import { productApi } from "../../../api/productApi";
import { Badge } from "../../../components/ui/Badge";
import { Button } from "../../../components/ui/Button";
import { ProductImage } from "../../../components/ui/ProductImage";
import { Skeleton } from "../../../components/ui/Skeleton";
import { useActiveBranchId } from "../../../hooks/useActiveBranchId";
import { formatDateTimeVN } from "../../../lib/datetime";
import { getPromoStatus } from "../../../lib/promoStatus";
import { useBranchStore } from "../../../store/useBranchStore";
import { useCartStore } from "../../../store/useCartStore";
import { useCartToastStore } from "../../../store/useCartToastStore";
import { ComboCard, enrichCombo, resolveComboMetrics } from "../components/ComboCard";

const formatCurrency = (amount: number) =>
  new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" }).format(amount);

const toMs = (value?: string | null) => (value ? new Date(value).getTime() : null);

interface BranchComboStock {
  id: string;
  name: string;
  address: string;
  /** Số combo chi nhánh ghép được từ tồn kho hiện tại */
  sets: number;
  missing: string[];
}

export function ComboDetailPage() {
  const { id = "" } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [quantity, setQuantity] = useState(1);

  const selectedBranch = useBranchStore((s) => s.selectedBranch);
  const setBranch = useBranchStore((s) => s.setBranch);
  const activeBranchId = useActiveBranchId();
  const addCombo = useCartStore((s) => s.addCombo);
  const setCartOpen = useCartStore((s) => s.setIsOpen);
  const showToast = useCartToastStore((s) => s.showToast);

  const {
    data: combo,
    isLoading: isLoadingCombo,
    error,
    refetch,
  } = useQuery({
    queryKey: ["combo", id],
    queryFn: () => comboApi.getComboById(id),
    enabled: !!id,
    refetchInterval: 30000,
  });

  const { data: products = [], isLoading: isLoadingProducts } = useQuery({
    queryKey: ["products"],
    queryFn: productApi.getProducts,
  });

  const { data: publicCombos = [] } = useQuery({
    queryKey: ["public-combos"],
    queryFn: comboApi.getPublicCombos,
  });

  const { data: branchInventory = [], isLoading: isLoadingInventory } = useQuery({
    queryKey: ["inventory", "branch", activeBranchId],
    queryFn: () => inventoryApi.getInventoryByBranch(activeBranchId),
    enabled: !!activeBranchId,
  });

  const comboItems = combo?.items || [];
  const itemStocks = useQueries({
    queries: comboItems.map((item) => ({
      queryKey: ["inventory", "product", item.product_id],
      queryFn: () => inventoryApi.getStockByProduct(item.product_id),
    })),
  });
  const isLoadingBranchStocks = itemStocks.some((q) => q.isLoading);
  const isBranchStocksError = itemStocks.some((q) => q.isError);

  const stockMap = useMemo(() => {
    const map = new Map<string, number>();
    branchInventory.forEach((item) => {
      if (item.product_id) map.set(String(item.product_id), item.available ?? 0);
    });
    return map;
  }, [branchInventory]);

  if (isLoadingCombo || (combo && (isLoadingProducts || isLoadingInventory))) {
    return (
      <div className="container mx-auto px-4 sm:px-6 py-8 max-w-6xl space-y-8">
        <Skeleton className="h-6 w-48 rounded-xl" />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 lg:gap-12 bg-surface p-6 sm:p-10 rounded-3xl border border-border">
          <Skeleton className="aspect-square w-full rounded-2xl" />
          <div className="space-y-4">
            <Skeleton className="h-10 w-3/4 rounded-xl" />
            <Skeleton className="h-16 w-full rounded-2xl" />
            <Skeleton className="h-48 w-full rounded-2xl" />
          </div>
        </div>
      </div>
    );
  }

  if (!combo) {
    const notFound = (error as { response?: { status?: number } } | null)?.response?.status === 404;
    return (
      <div className="container mx-auto px-4 py-20 text-center max-w-md">
        <div className="w-16 h-16 bg-danger-pastel text-danger-dark rounded-3xl flex items-center justify-center mx-auto mb-4">
          {notFound ? <Package className="w-8 h-8" /> : <AlertTriangle className="w-8 h-8" />}
        </div>
        <h1 className="text-xl font-bold text-foreground mb-2">
          {notFound ? "Combo không tồn tại" : "Không thể tải thông tin combo"}
        </h1>
        <p className="text-xs text-muted mb-6">
          {notFound
            ? "Combo này có thể đã bị gỡ hoặc đường dẫn không đúng."
            : "Đã xảy ra lỗi khi kết nối tới máy chủ, bạn thử lại giúp CSM nhé."}
        </p>
        <div className="flex justify-center gap-3">
          {!notFound && (
            <Button onClick={() => refetch()} className="rounded-2xl gap-2">
              <RotateCcw className="w-4 h-4" />
              Thử lại
            </Button>
          )}
          <Button asChild variant={notFound ? "default" : "outline"} className="rounded-2xl">
            <Link to="/deals?tab=combo">Xem các combo khác</Link>
          </Button>
        </div>
      </div>
    );
  }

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

  const status = getPromoStatus({
    isActive: combo.is_active,
    startMs: toMs(combo.start_date),
    endMs: toMs(combo.end_date),
    exhausted: isSoldOut,
  });
  // Suất ưu đãi tính chung toàn chuỗi, nên còn suất chưa chắc chi nhánh đang chọn đã đủ hàng
  const isOutAtBranch = status === "ACTIVE" && isOutOfStock;
  const totalUnits = resolvedItems.reduce((sum, i) => sum + i.requiredQty, 0);
  const canBuy = status === "ACTIVE" && !isOutOfStock && maxComboStock > 0;
  const safeQuantity = Math.min(quantity, Math.max(1, maxComboStock));
  const branchName = selectedBranch?.name || "chi nhánh này";

  const totalQuota = Number(combo.max_quantity) || 0;
  const soldCount = Math.min(totalQuota, Math.max(0, Number(combo.sold_count) || 0));

  const notice =
    status === "UPCOMING"
      ? `Combo sẽ mở bán từ ${formatDateTimeVN(combo.start_date)}. Bạn quay lại sau nhé!`
      : status === "ENDED"
        ? "Chương trình combo này đã kết thúc."
        : status === "SOLD_OUT"
          ? `Combo đã bán hết ${combo.max_quantity} suất ưu đãi. Bạn vẫn có thể mua lẻ từng món với giá thường.`
          : status === "PAUSED"
            ? "Combo này đang tạm ngưng bán."
            : isOutOfStock
              ? `${branchName} chưa đủ hàng cho combo này (thiếu ${outOfStockItems
                  .map((i) => i.name)
                  .join(", ")}). Bạn xem chi nhánh còn hàng ở bảng bên dưới nhé.`
              : null;

  const buyLabel = {
    ACTIVE: isOutOfStock ? "Tạm hết hàng" : "Thêm Combo Vào Giỏ",
    UPCOMING: "Chưa mở bán",
    PAUSED: "Tạm ngưng bán",
    SOLD_OUT: "Đã hết suất",
    ENDED: "Đã kết thúc",
  }[status];

  // Một chi nhánh chỉ bán được combo khi có đủ mọi món
  const branches = new Map<string, { name: string; address: string }>();
  itemStocks.forEach((q) =>
    (q.data || []).forEach((s) =>
      branches.set(s.branch_id, { name: s.branch_name, address: s.branch_address })
    )
  );
  const branchStocks: BranchComboStock[] = Array.from(branches, ([branchId, info]) => {
    const perItem = resolvedItems.map((item, idx) => {
      const available =
        itemStocks[idx]?.data?.find((s) => s.branch_id === branchId)?.available ?? 0;
      return { name: item.name, sets: Math.floor(available / item.requiredQty) };
    });
    return {
      id: branchId,
      ...info,
      sets: Math.max(0, Math.min(...perItem.map((p) => p.sets))),
      missing: perItem.filter((p) => p.sets <= 0).map((p) => p.name),
    };
  }).sort(
    (a, b) =>
      Number(b.id === activeBranchId) - Number(a.id === activeBranchId) || b.sets - a.sets
  );

  const otherCombos = publicCombos.filter((c) => c.id !== combo.id && !c.is_sold_out).slice(0, 3);

  const addToCart = () => {
    addCombo(enrichCombo(combo, products), maxComboStock, safeQuantity);
    showToast(`Đã thêm ${combo.name} vào giỏ hàng`);
  };

  const buyNow = () => {
    addCombo(enrichCombo(combo, products), maxComboStock, safeQuantity);
    setCartOpen(false);
    navigate("/checkout");
  };

  return (
    <div className="container mx-auto px-4 sm:px-6 py-8 max-w-6xl space-y-10" data-testid="combo-detail">
      <nav
        aria-label="Breadcrumb"
        className="flex items-center gap-2 text-xs text-muted overflow-x-auto whitespace-nowrap pb-1"
      >
        <Link to="/" className="hover:text-primary transition-colors font-medium">
          Trang chủ
        </Link>
        <ChevronRight className="w-3.5 h-3.5 flex-shrink-0" />
        <Link to="/deals?tab=combo" className="hover:text-primary transition-colors font-medium">
          Combo tiết kiệm
        </Link>
        <ChevronRight className="w-3.5 h-3.5 flex-shrink-0" />
        <span className="text-foreground font-semibold truncate max-w-[200px] sm:max-w-xs">{combo.name}</span>
      </nav>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-8 lg:gap-14 bg-surface p-5 sm:p-10 rounded-3xl border border-border shadow-card">
        {/* Ảnh combo; combo chưa có ảnh riêng thì ghép ảnh các món */}
        <div className="aspect-square bg-surface-soft rounded-3xl border border-border/80 overflow-hidden relative">
          {combo.image_url ? (
            <ProductImage
              src={combo.image_url}
              alt={combo.name}
              productName={combo.name}
              className="w-full h-full object-cover"
              loading="eager"
            />
          ) : (
            <div className="grid grid-cols-2 auto-rows-fr gap-2 p-3 h-full" data-testid="combo-collage">
              {resolvedItems.slice(0, 4).map((item, idx, shown) => (
                <div
                  key={item.product_id}
                  className={`relative min-h-0 rounded-2xl overflow-hidden bg-surface border border-border/60 ${
                    shown.length % 2 === 1 && idx === 0 ? "col-span-2" : ""
                  }`}
                >
                  <ProductImage
                    src={item.image}
                    alt={item.name}
                    productName={item.name}
                    className="absolute inset-0 w-full h-full object-contain p-2"
                    loading="eager"
                  />
                </div>
              ))}
            </div>
          )}
          {discountPercent > 0 && (
            <span className="absolute top-4 left-4 bg-danger text-white text-xs font-black px-3 py-1 rounded-full shadow-xs">
              -{discountPercent}%
            </span>
          )}
        </div>

        <div className="space-y-5 min-w-0">
          <div className="space-y-3">
            <h1 className="text-2xl sm:text-3xl font-extrabold text-foreground leading-snug break-words">
              {combo.name}
            </h1>
            {combo.description && (
              <p className="text-sm text-muted leading-relaxed break-words">{combo.description}</p>
            )}
          </div>

          <div className="p-4 sm:p-5 rounded-2xl bg-surface-soft border border-border/70 space-y-3">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span className="text-3xl font-black text-rose-600">{formatCurrency(comboPrice)}</span>
              {savings > 0 && (
                <>
                  <span className="text-base text-muted line-through font-medium">
                    {formatCurrency(originalTotal)}
                  </span>
                  <span className="text-sm font-bold text-primary-dark">
                    Tiết kiệm {formatCurrency(savings)} so với giá niêm yết
                  </span>
                </>
              )}
            </div>

            {isOutAtBranch && (
              <Badge variant="destructive" className="font-bold" data-testid="combo-out-at-branch">
                Tạm hết tại {branchName}
              </Badge>
            )}

            {totalQuota > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span className="text-muted">
                    Đã bán {soldCount} / {totalQuota} suất
                  </span>
                  <span
                    className={isSoldOut ? "text-danger-dark" : isOutAtBranch ? "text-muted" : "text-primary-dark"}
                  >
                    {isSoldOut
                      ? "Đã hết suất"
                      : `Còn ${remainingQuota} suất${isOutAtBranch ? " trên toàn chuỗi" : ""}`}
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-surface border border-border/60 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      isSoldOut ? "bg-danger" : isOutAtBranch ? "bg-slate-300" : "bg-primary"
                    }`}
                    style={{ width: `${Math.round((soldCount / totalQuota) * 100)}%` }}
                  />
                </div>
              </div>
            )}

            {combo.end_date && status !== "ENDED" && (
              <p className="flex items-center gap-1.5 text-xs text-muted">
                <CalendarClock className="w-4 h-4 shrink-0" />
                Áp dụng đến {formatDateTimeVN(combo.end_date)}
              </p>
            )}
          </div>

          <div>
            <h2 className="text-sm font-bold text-foreground mb-2">
              Combo gồm {resolvedItems.length} món
              {totalUnits > resolvedItems.length && `, tổng ${totalUnits} sản phẩm`}
            </h2>
            <ul className="divide-y divide-border/60 border border-border/80 rounded-2xl overflow-hidden">
              {resolvedItems.map((item) => (
                <li key={item.product_id} data-testid="combo-detail-item">
                  <Link
                    to={`/products/${item.product_id}`}
                    className="flex items-center gap-3 p-3 hover:bg-surface-soft/70 transition-colors group"
                  >
                    <div className="w-14 h-14 rounded-xl overflow-hidden bg-surface-soft border border-border/60 shrink-0">
                      <ProductImage
                        src={item.image}
                        alt={item.name}
                        productName={item.name}
                        iconClassName="w-4 h-4 text-primary"
                      />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-bold text-foreground group-hover:text-primary transition-colors line-clamp-2">
                        {item.name}
                      </p>
                      <p className="text-xs text-muted mt-0.5">
                        {item.requiredQty} x {formatCurrency(item.unitPrice)}
                        {item.stock < item.requiredQty && (
                          <span className="text-danger-dark font-semibold"> · Không đủ hàng tại chi nhánh</span>
                        )}
                      </p>
                    </div>
                    <span className="text-sm font-semibold text-foreground shrink-0">
                      {formatCurrency(item.unitPrice * item.requiredQty)}
                    </span>
                    <ChevronRight className="w-4 h-4 text-muted shrink-0" />
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div className="border-t border-border pt-5 space-y-3">
            {notice && (
              <div
                role="status"
                className="p-3.5 rounded-2xl bg-danger-pastel/70 border border-danger/25 text-danger-dark text-xs leading-relaxed"
              >
                {notice}
              </div>
            )}

            {canBuy && (
              <div className="flex items-center gap-3">
                <div className="flex items-center border border-border rounded-2xl bg-surface-soft p-1 w-fit">
                  <button
                    type="button"
                    onClick={() => setQuantity(Math.max(1, safeQuantity - 1))}
                    disabled={safeQuantity <= 1}
                    className="p-2.5 rounded-xl text-muted hover:text-foreground hover:bg-surface disabled:opacity-30 transition-all"
                    aria-label="Giảm số lượng"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <span className="w-10 text-center font-extrabold text-foreground text-sm">{safeQuantity}</span>
                  <button
                    type="button"
                    onClick={() => setQuantity(Math.min(maxComboStock, safeQuantity + 1))}
                    disabled={safeQuantity >= maxComboStock}
                    className="p-2.5 rounded-xl text-muted hover:text-foreground hover:bg-surface disabled:opacity-30 transition-all"
                    aria-label="Tăng số lượng"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
                <span className="text-xs text-muted">
                  Còn {maxComboStock} combo tại {branchName}
                </span>
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-3">
              <Button
                size="lg"
                variant="outline"
                className="sm:flex-1 h-12 rounded-2xl gap-2 text-sm font-bold"
                disabled={!canBuy}
                onClick={addToCart}
              >
                <ShoppingCart className="w-4 h-4" />
                {buyLabel}
              </Button>
              {canBuy && (
                <Button size="lg" className="sm:flex-1 h-12 rounded-2xl gap-2 text-sm font-bold" onClick={buyNow}>
                  <Zap className="w-4 h-4" />
                  Mua ngay
                </Button>
              )}
            </div>
          </div>
        </div>
      </div>

      <section className="bg-surface p-5 sm:p-8 rounded-3xl border border-border shadow-card space-y-5">
        <div>
          <h2 className="text-xl font-extrabold text-foreground flex items-center gap-2">
            <Store className="w-5 h-5 text-primary" />
            Chi nhánh có đủ hàng cho combo
          </h2>
          <p className="text-xs text-muted mt-1">
            Chi nhánh chỉ bán được combo khi còn đủ tất cả các món.
          </p>
        </div>

        {isLoadingBranchStocks ? (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-16 w-full rounded-2xl" />
            ))}
          </div>
        ) : isBranchStocksError ? (
          <div className="py-6 text-center text-xs text-muted space-y-3">
            <p>Không tải được tồn kho các chi nhánh.</p>
            <Button
              size="sm"
              variant="outline"
              className="rounded-xl"
              onClick={() => itemStocks.forEach((q) => q.isError && q.refetch())}
            >
              Thử lại
            </Button>
          </div>
        ) : branchStocks.length === 0 ? (
          <p className="py-6 text-center text-xs text-muted">Chưa có thông tin tồn kho cho combo này.</p>
        ) : (
          <ul className="divide-y divide-border/60 border border-border/80 rounded-2xl overflow-hidden">
            {branchStocks.map((branch) => {
              const isCurrent = branch.id === activeBranchId;
              return (
                <li
                  key={branch.id}
                  data-testid="combo-detail-branch"
                  className={`p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    isCurrent ? "bg-primary-tint/50" : ""
                  }`}
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-sm text-foreground">{branch.name}</span>
                      {isCurrent && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-primary text-white">
                          <Check className="w-3 h-3" />
                          Đang chọn
                        </span>
                      )}
                    </div>
                    {branch.address && (
                      <p className="text-xs text-muted flex items-center gap-1.5">
                        <MapPin className="w-3 h-3 shrink-0" />
                        <span className="truncate">{branch.address}</span>
                      </p>
                    )}
                    {branch.missing.length > 0 && (
                      <p className="text-xs text-danger-dark">Thiếu: {branch.missing.join(", ")}</p>
                    )}
                  </div>
                  <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                    <Badge variant={branch.sets > 0 ? "success" : "destructive"}>
                      {branch.sets > 0 ? `Đủ hàng cho ${branch.sets} combo` : "Không đủ hàng"}
                    </Badge>
                    {!isCurrent && branch.sets > 0 && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="rounded-xl text-xs font-bold h-9"
                        onClick={() => setBranch({ id: branch.id, name: branch.name, address: branch.address })}
                      >
                        Chọn chi nhánh này
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {otherCombos.length > 0 && (
        <section className="space-y-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-xl font-extrabold text-foreground">Combo khác</h2>
            <Link to="/deals?tab=combo" className="text-xs font-bold text-primary-dark hover:underline">
              Xem tất cả combo
            </Link>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {otherCombos.map((other) => (
              <ComboCard
                key={other.id}
                combo={other}
                products={products}
                stockMap={stockMap}
                branchName={selectedBranch?.name}
                onBuyCombo={(c, maxStock) => {
                  addCombo(enrichCombo(c, products), maxStock, 1);
                  showToast(`Đã thêm ${c.name} vào giỏ hàng`);
                }}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
