import { ChevronDown, ChevronUp } from "lucide-react";

export interface LoadMoreBarProps {
  /** Số mục hiện đang hiển thị */
  shown: number;
  /** Tổng số mục có sẵn */
  total: number;
  /** Callback khi nhấn Xem thêm */
  onLoadMore: () => void;
  /** Callback khi nhấn Thu gọn (chỉ truyền khi đang ở trạng thái đã mở rộng) */
  onCollapse?: () => void;
  className?: string;
}

export function LoadMoreBar({
  shown,
  total,
  onLoadMore,
  onCollapse,
  className = "",
}: LoadMoreBarProps) {
  const hasMore = shown < total;
  if (!hasMore && !onCollapse) return null;

  return (
    <div className={`flex items-center justify-center gap-4 pt-2 ${className}`}>
      {hasMore && (
        <button
          type="button"
          onClick={onLoadMore}
          className="inline-flex items-center gap-1 bg-transparent border-0 text-sm font-bold text-primary-dark hover:text-primary hover:underline underline-offset-4 transition-colors cursor-pointer"
        >
          <span>Xem thêm</span>
          <ChevronDown className="w-4 h-4" />
        </button>
      )}

      {onCollapse && (
        <button
          type="button"
          onClick={onCollapse}
          className="inline-flex items-center gap-1 bg-transparent border-0 text-sm font-semibold text-muted hover:text-foreground hover:underline underline-offset-4 transition-colors cursor-pointer"
        >
          <span>Thu gọn</span>
          <ChevronUp className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}
