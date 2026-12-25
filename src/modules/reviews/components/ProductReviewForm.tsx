import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { reviewApi, type ProductReview } from "../../../api/reviewApi";
import { Button } from "../../../components/ui/Button";
import { StarInput } from "../../../components/ui/StarRating";
import { toast } from "../../../store/useToastStore";

interface ProductReviewFormProps {
  product: { id: string; name: string };
  /** Đánh giá đã viết: form chuyển sang sửa */
  review?: ProductReview | null;
  onDone?: () => void;
  onCancel?: () => void;
}

/** Form chấm sao và nhận xét một sản phẩm khách đã nhận. */
export function ProductReviewForm({ product, review, onDone, onCancel }: ProductReviewFormProps) {
  const queryClient = useQueryClient();
  const [rating, setRating] = useState(review?.rating ?? 5);
  const [comment, setComment] = useState(review?.comment ?? "");

  const save = useMutation({
    mutationFn: () => reviewApi.saveMyProductReview(product.id, { rating, comment: comment.trim() }),
    onSuccess: () => {
      toast.success(review ? "Đã cập nhật đánh giá của bạn" : `Cảm ơn bạn đã đánh giá ${product.name}`);
      for (const key of ["product-ratings", "product-reviews", "my-product-reviews"]) {
        queryClient.invalidateQueries({ queryKey: [key] });
      }
      onDone?.();
    },
  });
  const apiMessage = (save.error as any)?.response?.data?.message;
  const error = save.isError ? (Array.isArray(apiMessage) ? apiMessage.join(", ") : apiMessage) || "Chưa gửi được đánh giá. Vui lòng thử lại." : "";

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (comment.trim() && !save.isPending) save.mutate();
      }}
      className="space-y-3"
      aria-label={`Đánh giá ${product.name}`}
    >
      <StarInput value={rating} onChange={setRating} />
      <textarea
        required
        rows={3}
        maxLength={1000}
        value={comment}
        onChange={(e) => setComment(e.target.value)}
        aria-label="Nhận xét"
        placeholder="Sản phẩm có đúng ý bạn không? Chia sẻ để người mua sau tham khảo nhé."
        className="w-full rounded-2xl border border-border bg-surface-soft p-3 text-xs sm:text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
      />
      {error && (
        <p role="alert" className="p-2.5 rounded-xl bg-danger-pastel text-danger-dark text-xs">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={save.isPending || !comment.trim()} className="rounded-xl text-xs font-semibold">
          {save.isPending ? "Đang gửi..." : review ? "Lưu thay đổi" : "Gửi đánh giá"}
        </Button>
        {onCancel && (
          <Button type="button" size="sm" variant="ghost" onClick={onCancel} className="rounded-xl text-xs font-semibold">
            Để sau
          </Button>
        )}
      </div>
    </form>
  );
}
