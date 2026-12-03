interface EmptyStateProps {
  icon?: React.ComponentType<{ className?: string }>;
  title: string;
  description?: string;
  action?: React.ReactNode;
  compact?: boolean;
}

/** Trạng thái rỗng dùng chung: icon nhỏ, 1 câu, 1 nút (tuỳ chọn). */
export function EmptyState({ icon: Icon, title, description, action, compact }: EmptyStateProps) {
  return (
    <div className={`flex flex-col items-center text-center gap-2 ${compact ? "py-8 px-4" : "py-12 px-6"}`}>
      {Icon && (
        <span className="w-10 h-10 rounded-xl bg-surface-soft border border-border flex items-center justify-center text-muted">
          <Icon className="w-5 h-5" />
        </span>
      )}
      <p className="text-sm font-semibold text-foreground">{title}</p>
      {description && <p className="text-sm text-muted max-w-sm">{description}</p>}
      {action && <div className="pt-1">{action}</div>}
    </div>
  );
}
