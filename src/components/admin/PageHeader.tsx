import { RefreshCw } from "lucide-react";

interface PageHeaderProps {
  title: string;
  /** Một dòng phụ ngắn (tuỳ chọn) — chỉ dùng khi thật cần, ví dụ phạm vi đang xem */
  subtitle?: React.ReactNode;
  /** Các nút bên phải: bộ lọc phạm vi, nút làm mới, nút chính */
  actions?: React.ReactNode;
}

/** Tiêu đề trang thống nhất cho khu quản trị: 1 dòng tiêu đề + nút thao tác bên phải. */
export function PageHeader({ title, subtitle, actions }: PageHeaderProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-xl sm:text-2xl font-bold text-foreground tracking-tight">{title}</h1>
        {subtitle && <p className="text-sm text-muted mt-0.5">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

interface RefreshButtonProps {
  onClick: () => void;
  loading?: boolean;
  label?: string;
}

/** Nút làm mới dạng icon, dùng chung mọi trang. */
export function RefreshButton({ onClick, loading, label = "Làm mới" }: RefreshButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={loading}
      aria-label={label}
      title={label}
      className="inline-flex items-center justify-center w-9 h-9 rounded-xl border border-border bg-surface text-muted hover:text-foreground hover:border-primary/40 transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
    >
      <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin text-primary" : ""}`} />
    </button>
  );
}
