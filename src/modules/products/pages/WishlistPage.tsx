import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Heart } from "lucide-react";
import { productApi } from "../../../api/productApi";
import { Button } from "../../../components/ui/Button";
import { ErrorState } from "../../../components/ui/ErrorState";
import { Skeleton } from "../../../components/ui/Skeleton";
import { useBranchStockMap } from "../../../hooks/useBranchStockMap";
import { useProductsWithFlashSale } from "../../../hooks/useProductsWithFlashSale";
import { useAuthStore } from "../../../store/useAuthStore";
import { useBranchStore } from "../../../store/useBranchStore";
import { toast } from "../../../store/useToastStore";
import { useWishlistStore } from "../../../store/useWishlistStore";
import type { Product } from "../../../types/product";
import { ProductCard } from "../components/ProductCard";
import { QuickViewModal } from "../components/QuickViewModal";

const NO_PRODUCTS: Product[] = [];

/** Sản phẩm khách đã bấm tim. Chưa đăng nhập thì xem danh sách lưu trên máy. */
export function WishlistPage() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const branchName = useBranchStore((s) => s.selectedBranch?.name);
  const { productIds, toggle } = useWishlistStore();
  const location = useLocation();
  const [quickViewProduct, setQuickViewProduct] = useState<Product | null>(null);
  const [isCleaning, setIsCleaning] = useState(false);

  const { data: products = NO_PRODUCTS, isLoading, refetch } = useQuery({
    queryKey: ["products"],
    queryFn: () => productApi.getProducts(),
  });
  const stockMap = useBranchStockMap();
  const productById = new Map(useProductsWithFlashSale(products).map((p) => [p.id, p]));
  const saved = productIds.map((id) => productById.get(id)).filter((p): p is Product => Boolean(p));
  const unavailableIds = productIds.filter((id) => !productById.has(id));

  const removeUnavailable = async () => {
    setIsCleaning(true);
    try {
      for (const id of unavailableIds) await toggle(id);
    } catch {
      toast.error("Chưa bỏ được hết các món ngừng bán. Vui lòng thử lại.");
    } finally {
      setIsCleaning(false);
    }
  };

  return (
    <div className="container mx-auto px-4 sm:px-6 py-8 max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-foreground flex items-center gap-2">
          <Heart className="w-6 h-6 text-rose-500 fill-current" aria-hidden="true" />
          Sản phẩm yêu thích
        </h1>
        {productIds.length > 0 && !isLoading && <p className="text-xs sm:text-sm text-muted mt-1">{saved.length} sản phẩm đang bán</p>}
      </div>

      {!isAuthenticated && productIds.length > 0 && (
        <p className="p-3.5 rounded-2xl bg-primary-tint/50 border border-primary/20 text-xs sm:text-sm text-foreground">
          Danh sách đang lưu trên máy này.{" "}
          <Link to="/login" state={{ from: location }} className="font-bold text-primary-dark hover:underline">
            Đăng nhập
          </Link>{" "}
          để lưu vào tài khoản và xem trên máy khác.
        </p>
      )}

      {productIds.length === 0 ? (
        <div className="text-center py-16 px-6 bg-surface rounded-3xl border border-border shadow-card space-y-3">
          <Heart className="w-10 h-10 mx-auto text-rose-300" aria-hidden="true" />
          <h2 className="text-base font-bold text-foreground">Bạn chưa lưu sản phẩm nào</h2>
          <p className="text-xs sm:text-sm text-muted">Bấm trái tim trên sản phẩm bạn thích để xem lại ở đây.</p>
          <Button asChild className="rounded-2xl text-xs font-semibold">
            <Link to="/products">Xem sản phẩm</Link>
          </Button>
        </div>
      ) : isLoading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {productIds.slice(0, 4).map((id) => (
            <Skeleton key={id} className="h-80 rounded-3xl" />
          ))}
        </div>
      ) : products.length === 0 ? (
        <ErrorState message="Không tải được sản phẩm yêu thích." onRetry={() => refetch()} />
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 items-stretch">
            {saved.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                availableStock={stockMap.get(product.id)}
                branchName={branchName}
                onQuickView={setQuickViewProduct}
              />
            ))}
          </div>
          {unavailableIds.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-surface-soft border border-border text-xs sm:text-sm text-muted">
              <span>{unavailableIds.length} sản phẩm bạn lưu đã ngừng bán.</span>
              <Button size="sm" variant="outline" disabled={isCleaning} onClick={removeUnavailable} className="rounded-xl text-xs">
                Bỏ khỏi danh sách
              </Button>
            </div>
          )}
        </>
      )}

      <QuickViewModal
        product={quickViewProduct}
        isOpen={!!quickViewProduct}
        onClose={() => setQuickViewProduct(null)}
        availableStock={quickViewProduct ? stockMap.get(quickViewProduct.id) : undefined}
        branchName={branchName}
      />
    </div>
  );
}
