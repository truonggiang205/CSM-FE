import { useEffect, useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Eye, EyeOff, MessageSquareReply, MessageSquareText, Search, Star } from "lucide-react";
import { reviewApi, type AdminReview, type ReviewStatusFilter, type ReviewType } from "../../../api/reviewApi";
import { EmptyState } from "../../../components/admin/EmptyState";
import { FilterTabs } from "../../../components/admin/FilterTabs";
import { PageHeader, RefreshButton } from "../../../components/admin/PageHeader";
import { Badge } from "../../../components/ui/Badge";
import { Button } from "../../../components/ui/Button";
import { Card } from "../../../components/ui/Card";
import { ErrorState } from "../../../components/ui/ErrorState";
import { FilterSelect } from "../../../components/ui/FilterSelect";
import { Input } from "../../../components/ui/Input";
import { Pagination } from "../../../components/ui/Pagination";
import { Skeleton } from "../../../components/ui/Skeleton";
import { Stars } from "../../../components/ui/StarRating";
import { formatDateTimeVN } from "../../../lib/datetime";
import { toast } from "../../../store/useToastStore";
import { StoreReply } from "../components/StoreReply";

const TYPE_TABS: { value: ReviewType; label: string }[] = [
  { value: "PRODUCT", label: "Theo sản phẩm" },
  { value: "ORDER", label: "Theo đơn hàng" },
];
const STATUS_OPTIONS: { value: ReviewStatusFilter; label: string }[] = [
  { value: "ALL", label: "Tất cả trạng thái" },
  { value: "UNREPLIED", label: "Chưa trả lời" },
  { value: "VISIBLE", label: "Đang hiện" },
  { value: "HIDDEN", label: "Đã ẩn" },
];
const RATING_OPTIONS = [{ value: "ALL", label: "Mọi số sao" }, ...[5, 4, 3, 2, 1].map((n) => ({ value: String(n), label: `${n} sao` }))];

/** Quản trị viên xem, trả lời và ẩn đánh giá của khách. */
export function AdminReviewsPage() {
  const queryClient = useQueryClient();
  const [type, setType] = useState<ReviewType>("PRODUCT");
  const [status, setStatus] = useState<ReviewStatusFilter>("ALL");
  const [rating, setRating] = useState("ALL");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const { data, isLoading, isError, isFetching, refetch } = useQuery({
    queryKey: ["admin-reviews", type, status, rating, search, page, pageSize],
    queryFn: () =>
      reviewApi.getAdminReviews({
        type,
        status: status === "ALL" ? undefined : status,
        rating: rating === "ALL" ? undefined : Number(rating),
        search: search || undefined,
        page,
        limit: pageSize,
      }),
    placeholderData: keepPreviousData,
  });

  // Đổi bộ lọc thì về trang đầu
  const withFirstPage =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      set(value);
      setPage(1);
    };

  const refreshReviews = () => {
    for (const key of ["admin-reviews", "product-ratings", "product-reviews", "public-order-reviews"]) {
      queryClient.invalidateQueries({ queryKey: [key] });
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Đánh giá"
        subtitle="Đánh giá bị ẩn không hiện trên web và không tính vào điểm trung bình"
        actions={<RefreshButton onClick={() => refetch()} loading={isFetching} />}
      />

      <div className="flex flex-wrap items-center gap-3">
        <FilterTabs options={TYPE_TABS} value={type} onChange={withFirstPage(setType)} ariaLabel="Loại đánh giá" />
        <FilterSelect value={status} options={STATUS_OPTIONS} onChange={withFirstPage(setStatus)} ariaLabel="Lọc theo trạng thái" />
        <FilterSelect
          value={rating}
          options={RATING_OPTIONS}
          onChange={withFirstPage(setRating)}
          ariaLabel="Lọc theo số sao"
          icon={<Star className="w-4 h-4 text-amber-400 shrink-0" />}
        />
        <div className="relative w-full sm:w-72">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted" aria-hidden="true" />
          <Input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            maxLength={100}
            placeholder="Tìm sản phẩm, khách, nội dung..."
            aria-label="Tìm đánh giá"
            className="pl-9"
          />
        </div>
      </div>

      <Card className="rounded-2xl border border-border bg-surface shadow-card overflow-hidden">
        {isError ? (
          <ErrorState message="Không tải được danh sách đánh giá." onRetry={() => refetch()} className="border-0 shadow-none" />
        ) : isLoading || !data ? (
          <div className="p-5 space-y-3">
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </div>
        ) : data.items.length === 0 ? (
          <EmptyState icon={MessageSquareText} title="Không có đánh giá phù hợp" />
        ) : (
          <>
            <ul className="divide-y divide-border/60">
              {data.items.map((review) => (
                <ReviewRow key={review.id} type={type} review={review} onChanged={refreshReviews} />
              ))}
            </ul>
            <Pagination
              page={page}
              pageSize={pageSize}
              total={data.total}
              onPageChange={setPage}
              onPageSizeChange={withFirstPage(setPageSize)}
              className="px-4 py-3 border-t border-border bg-surface-soft/40"
            />
          </>
        )}
      </Card>
    </div>
  );
}

function ReviewRow({ type, review, onChanged }: { type: ReviewType; review: AdminReview; onChanged: () => void }) {
  const [reply, setReply] = useState<string | null>(null);
  const subject = "product_name" in review ? review.product_name : review.purchased_item || "Đơn hàng CSM";

  const moderate = useMutation({
    mutationFn: (payload: { isHidden?: boolean; reply?: string }) => reviewApi.moderate(type, review.id, payload),
    onSuccess: (_, payload) => {
      setReply(null);
      toast.success(
        payload.isHidden !== undefined
          ? payload.isHidden
            ? "Đã ẩn đánh giá khỏi web"
            : "Đánh giá đã hiện lại trên web"
          : payload.reply
            ? "Đã lưu câu trả lời"
            : "Đã xoá câu trả lời",
      );
      onChanged();
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || "Chưa cập nhật được đánh giá. Vui lòng thử lại."),
  });

  return (
    <li className="p-4 sm:px-5 space-y-2.5" data-testid="admin-review">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold text-foreground">{subject}</span>
            {review.is_hidden && <Badge variant="warning">Đã ẩn</Badge>}
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
            <Stars value={review.rating} className="w-3.5 h-3.5" />
            <span>{review.customer_name}</span>
            <span>{formatDateTimeVN(review.created_at)}</span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" disabled={moderate.isPending} onClick={() => setReply(review.admin_reply ?? "")} className="gap-1.5">
            <MessageSquareReply className="w-3.5 h-3.5" />
            {review.admin_reply ? "Sửa trả lời" : "Trả lời"}
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={moderate.isPending}
            onClick={() => moderate.mutate({ isHidden: !review.is_hidden })}
            className="gap-1.5"
          >
            {review.is_hidden ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            {review.is_hidden ? "Hiện lại" : "Ẩn"}
          </Button>
        </div>
      </div>
      <p className="text-sm text-foreground whitespace-pre-line break-words">{review.comment}</p>

      {reply === null ? (
        <StoreReply text={review.admin_reply} />
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            moderate.mutate({ reply: reply.trim() });
          }}
          className="space-y-2"
        >
          <textarea
            autoFocus
            rows={3}
            maxLength={1000}
            value={reply}
            onChange={(e) => setReply(e.target.value)}
            aria-label={`Trả lời đánh giá của ${review.customer_name}`}
            placeholder="Câu trả lời hiện công khai dưới đánh giá"
            className="w-full rounded-xl border border-border bg-surface p-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
          <div className="flex gap-2">
            {/* Để trống rồi lưu = xoá câu trả lời đã có */}
            <Button type="submit" size="sm" disabled={moderate.isPending || (!reply.trim() && !review.admin_reply)}>
              {!reply.trim() && review.admin_reply ? "Xoá câu trả lời" : "Lưu câu trả lời"}
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setReply(null)}>
              Huỷ
            </Button>
          </div>
        </form>
      )}
    </li>
  );
}
