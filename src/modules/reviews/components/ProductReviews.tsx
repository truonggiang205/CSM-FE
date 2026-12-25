import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { MessageSquareQuote, PencilLine } from "lucide-react";
import { reviewApi } from "../../../api/reviewApi";
import { Button } from "../../../components/ui/Button";
import { ErrorState } from "../../../components/ui/ErrorState";
import { Skeleton } from "../../../components/ui/Skeleton";
import { Stars } from "../../../components/ui/StarRating";
import { formatDateVN } from "../../../lib/datetime";
import { useAuthStore } from "../../../store/useAuthStore";
import { ProductReviewForm } from "./ProductReviewForm";
import { StoreReply } from "./StoreReply";

const PAGE_SIZE = 5;

/** Phần đánh giá ở trang chi tiết: điểm trung bình, phân bố sao, danh sách nhận xét và form cho khách đã nhận hàng. */
export function ProductReviews({ product }: { product: { id: string; name: string } }) {
  const { isAuthenticated, user } = useAuthStore();
  const location = useLocation();
  const [page, setPage] = useState(1);
  const [star, setStar] = useState<number | undefined>();
  const [isEditing, setIsEditing] = useState(false);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["product-reviews", product.id, page, star],
    queryFn: () => reviewApi.getProductReviews(product.id, { page, limit: PAGE_SIZE, rating: star }),
    placeholderData: keepPreviousData,
  });
  const { data: mine } = useQuery({
    queryKey: ["my-product-reviews", user?.id, product.id],
    queryFn: () => reviewApi.getMyProductReview(product.id),
    enabled: isAuthenticated,
  });

  const filterBy = (next?: number) => {
    setStar(next);
    setPage(1);
  };

  return (
    <section
      id="danh-gia"
      aria-labelledby="product-reviews-title"
      className="bg-surface rounded-3xl border border-border shadow-card p-6 sm:p-8 space-y-6 scroll-mt-24"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="product-reviews-title" className="text-lg sm:text-xl font-extrabold text-foreground flex items-center gap-2">
          <MessageSquareQuote className="w-5 h-5 text-primary" aria-hidden="true" />
          Đánh giá sản phẩm
        </h2>
        {mine?.canReview && !isEditing && (
          <Button size="sm" variant="outline" onClick={() => setIsEditing(true)} className="rounded-xl text-xs font-semibold gap-1.5">
            <PencilLine className="w-3.5 h-3.5" />
            {mine.review ? "Sửa đánh giá của bạn" : "Viết đánh giá"}
          </Button>
        )}
      </div>

      {isEditing && mine?.canReview && (
        <div className="p-4 rounded-2xl border border-primary/25 bg-primary-tint/20">
          <ProductReviewForm
            product={product}
            review={mine.review}
            onDone={() => setIsEditing(false)}
            onCancel={() => setIsEditing(false)}
          />
        </div>
      )}
      {!isAuthenticated && (
        <p className="text-xs text-muted">
          Đã mua sản phẩm này?{" "}
          <Link to="/login" state={{ from: location }} className="font-bold text-primary-dark hover:underline">
            Đăng nhập
          </Link>{" "}
          để đánh giá.
        </p>
      )}
      {mine && !mine.canReview && (
        <p className="text-xs text-muted">Bạn đánh giá được sản phẩm này sau khi nhận đơn hàng có sản phẩm.</p>
      )}

      {isError ? (
        <ErrorState message="Không tải được đánh giá." onRetry={() => refetch()} className="border-0 shadow-none py-4" />
      ) : isLoading || !data ? (
        <Skeleton className="h-28 w-full rounded-2xl" />
      ) : data.count === 0 ? (
        <p className="py-6 text-center text-sm text-muted">Sản phẩm chưa có đánh giá nào.</p>
      ) : (
        <>
          <div className="flex flex-col sm:flex-row gap-5 sm:gap-8 sm:items-center p-5 rounded-2xl bg-surface-soft border border-border/70">
            <div className="text-center shrink-0" data-testid="review-average">
              <p className="text-4xl font-black text-foreground tabular-nums">{data.average.toLocaleString("vi-VN")}</p>
              <Stars value={data.average} />
              <p className="text-xs text-muted mt-1">{data.count} đánh giá</p>
            </div>
            <div className="flex-1 space-y-1">
              {[5, 4, 3, 2, 1].map((n) => {
                const count = data.distribution[n] ?? 0;
                return (
                  <button
                    key={n}
                    type="button"
                    disabled={count === 0}
                    aria-pressed={star === n}
                    aria-label={`Lọc ${n} sao, ${count} đánh giá`}
                    onClick={() => filterBy(star === n ? undefined : n)}
                    className={`w-full flex items-center gap-3 px-2 py-1 rounded-lg text-xs tabular-nums transition-colors ${
                      star === n ? "bg-primary-tint font-bold text-primary-dark" : "text-muted enabled:hover:bg-surface"
                    }`}
                  >
                    <span className="w-9 text-left">{n} sao</span>
                    <span className="flex-1 h-2 rounded-full bg-border/60 overflow-hidden">
                      <span className="block h-full rounded-full bg-amber-400" style={{ width: `${(count / data.count) * 100}%` }} />
                    </span>
                    <span className="w-8 text-right">{count}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {star && (
            <button type="button" onClick={() => filterBy()} className="text-xs font-bold text-primary-dark hover:underline cursor-pointer">
              Đang xem đánh giá {star} sao. Xem tất cả
            </button>
          )}

          <ul className="divide-y divide-border/60">
            {data.items.map((r) => (
              <li key={r.id} className="py-4 first:pt-0 last:pb-0 space-y-2">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="text-sm font-bold text-foreground">{r.customer_name}</span>
                  <Stars value={r.rating} className="w-3.5 h-3.5" />
                  <span className="text-xs text-muted">{formatDateVN(r.created_at)}</span>
                </div>
                <p className="text-sm text-foreground whitespace-pre-line break-words">{r.comment}</p>
                <StoreReply text={r.admin_reply} />
              </li>
            ))}
          </ul>

          {data.totalPages > 1 && (
            <div className="flex items-center justify-center gap-3 text-xs text-muted">
              <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)} className="rounded-xl text-xs">
                Trang trước
              </Button>
              <span>
                Trang {data.page} / {data.totalPages}
              </span>
              <Button size="sm" variant="outline" disabled={page >= data.totalPages} onClick={() => setPage(page + 1)} className="rounded-xl text-xs">
                Trang sau
              </Button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
