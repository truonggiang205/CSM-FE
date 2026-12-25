import { Heart } from "lucide-react";
import { cn } from "../../../lib/utils";
import { toast } from "../../../store/useToastStore";
import { useWishlistStore } from "../../../store/useWishlistStore";

interface WishlistButtonProps {
  product: { id: string; name: string };
  /** Hiện thêm chữ cạnh trái tim (trang chi tiết sản phẩm) */
  withLabel?: boolean;
  className?: string;
}

/** Nút tim lưu / bỏ sản phẩm yêu thích, dùng chung cho thẻ sản phẩm, xem nhanh và trang chi tiết. */
export function WishlistButton({ product, withLabel, className }: WishlistButtonProps) {
  const isLiked = useWishlistStore((s) => s.productIds.includes(product.id));
  const toggle = useWishlistStore((s) => s.toggle);

  const handleClick = async (e: React.MouseEvent) => {
    // Nút nằm trong thẻ liên kết: không chuyển trang
    e.preventDefault();
    e.stopPropagation();
    try {
      const added = await toggle(product.id);
      toast.success(added ? `Đã lưu ${product.name} vào yêu thích` : `Đã bỏ ${product.name} khỏi yêu thích`);
    } catch {
      toast.error("Chưa cập nhật được sản phẩm yêu thích. Vui lòng thử lại.");
    }
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      aria-pressed={isLiked}
      aria-label={isLiked ? `Bỏ yêu thích ${product.name}` : `Yêu thích ${product.name}`}
      className={cn(
        "inline-flex items-center justify-center gap-2 rounded-full border bg-surface/90 backdrop-blur-xs shadow-xs transition-colors cursor-pointer",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
        withLabel ? "h-10 px-4 text-xs font-bold" : "w-9 h-9",
        isLiked ? "border-rose-300 text-rose-500" : "border-border text-muted hover:text-rose-500 hover:border-rose-200",
        className
      )}
    >
      <Heart className={cn("w-4 h-4", isLiked && "fill-current")} aria-hidden="true" />
      {withLabel && <span>{isLiked ? "Đã yêu thích" : "Yêu thích"}</span>}
    </button>
  );
}
