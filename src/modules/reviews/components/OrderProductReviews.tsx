import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Star } from "lucide-react";
import type { Order } from "../../../api/orderApi";
import { reviewApi } from "../../../api/reviewApi";
import { Button } from "../../../components/ui/Button";
import { ErrorState } from "../../../components/ui/ErrorState";
import { Skeleton } from "../../../components/ui/Skeleton";
import { Stars } from "../../../components/ui/StarRating";
import { ProductReviewForm } from "./ProductReviewForm";
import { StoreReply } from "./StoreReply";

/** Các sản phẩm khác nhau trong đơn, tính cả món nằm trong combo. */
function getOrderProducts(order: Order) {
  const products = new Map<string, string>();
  for (const item of order.items) {
    if (item.item_type === "COMBO") {
      for (const part of item.combo_items_snapshot ?? []) products.set(part.productId, part.productName);
    } else {
      products.set(item.product_id, item.product_name_snapshot);
    }
  }
  return Array.from(products, ([id, name]) => ({ id, name }));
}

/** Khách đánh giá từng sản phẩm của đơn đã giao. */
export function OrderProductReviews({ order }: { order: Order }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const products = useMemo(() => getOrderProducts(order), [order]);
  const { data: reviews, isError, refetch } = useQuery({
    queryKey: ["my-product-reviews", order.user_id],
    queryFn: reviewApi.getMyReviews,
  });
  const reviewByProduct = new Map((reviews ?? []).map((r) => [r.product_id, r]));

  // Mở từ nút "Đánh giá" ở danh sách đơn: cuộn tới đây sau khi trang đã cuộn về đầu
  const sectionRef = useRef<HTMLElement>(null);
  const { hash } = useLocation();
  useEffect(() => {
    if (hash !== "#danh-gia") return;
    const timer = setTimeout(() => sectionRef.current?.scrollIntoView({ block: "start" }), 150);
    return () => clearTimeout(timer);
  }, [hash]);

  return (
    <section
      ref={sectionRef}
      aria-labelledby="order-product-reviews-title"
      className="bg-surface rounded-3xl border border-border p-6 shadow-card space-y-4 scroll-mt-24"
    >
      <h3 id="order-product-reviews-title" className="font-bold text-base text-foreground flex items-center gap-2">
        <Star className="w-4 h-4 text-amber-400 fill-amber-400" aria-hidden="true" />
        Đánh giá sản phẩm đã nhận
      </h3>
      {isError ? (
        <ErrorState message="Không tải được đánh giá của bạn." onRetry={() => refetch()} className="border-0 shadow-none py-4" />
      ) : !reviews ? (
        <Skeleton className="h-16 w-full rounded-2xl" />
      ) : (
        <ul className="divide-y divide-border/60">
          {products.map((product) => {
            const review = reviewByProduct.get(product.id);
            const isOpen = openId === product.id;
            return (
              <li key={product.id} className="py-3.5 first:pt-0 last:pb-0 space-y-2.5">
                <div className="flex items-center justify-between gap-3">
                  <Link to={`/products/${product.id}`} className="text-sm font-semibold text-foreground hover:text-primary min-w-0">
                    {product.name}
                  </Link>
                  {!isOpen && (
                    <Button
                      size="sm"
                      variant={review ? "ghost" : "outline"}
                      onClick={() => setOpenId(product.id)}
                      aria-label={`${review ? "Sửa đánh giá" : "Đánh giá"} ${product.name}`}
                      className="rounded-xl text-xs font-semibold shrink-0"
                    >
                      {review ? "Sửa" : "Đánh giá"}
                    </Button>
                  )}
                </div>
                {isOpen ? (
                  <ProductReviewForm
                    product={product}
                    review={review}
                    onDone={() => setOpenId(null)}
                    onCancel={() => setOpenId(null)}
                  />
                ) : (
                  review && (
                    <div className="space-y-2">
                      <Stars value={review.rating} />
                      <p className="text-xs sm:text-sm text-muted whitespace-pre-line break-words">{review.comment}</p>
                      <StoreReply text={review.admin_reply} />
                    </div>
                  )
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
