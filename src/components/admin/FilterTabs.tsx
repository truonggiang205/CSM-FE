export interface FilterTabOption<T extends string> {
  value: T;
  label: string;
  count?: number;
  /** Màu số đếm khi tab chưa được chọn */
  tone?: "default" | "warning" | "danger" | "success" | "info";
}

interface FilterTabsProps<T extends string> {
  options: FilterTabOption<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel?: string;
}

const TONE: Record<NonNullable<FilterTabOption<string>["tone"]>, string> = {
  default: "bg-surface-soft text-muted",
  warning: "bg-warning-pastel text-warning-dark",
  danger: "bg-danger-pastel text-danger-dark",
  success: "bg-success-pastel text-success-dark",
  info: "bg-info-pastel text-info-dark",
};

/** Tab lọc trạng thái có kèm số đếm — thay cho hàng thẻ thống kê trùng bộ lọc. */
export function FilterTabs<T extends string>({ options, value, onChange, ariaLabel = "Lọc theo trạng thái" }: FilterTabsProps<T>) {
  return (
    <div role="tablist" aria-label={ariaLabel} className="flex flex-wrap items-center gap-1.5">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(o.value)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-sm font-semibold border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${
              active
                ? "bg-primary-tint text-primary-dark border-primary/30"
                : "bg-surface text-muted border-border hover:text-foreground hover:border-primary/30"
            }`}
          >
            {o.label}
            {typeof o.count === "number" && (
              <span
                className={`min-w-[1.5rem] px-1.5 rounded-full text-xs font-bold tabular-nums ${
                  active ? "bg-primary text-white" : TONE[o.tone ?? "default"]
                }`}
              >
                {o.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
