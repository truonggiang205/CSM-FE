import { Store } from "lucide-react";

export interface BranchStockEntry {
  id: string;
  name: string;
  /** Số còn bán được tại chi nhánh (đã trừ hàng đang giữ). */
  value: number;
  /** Ghi chú ngắn, ví dụ món đang thiếu nhất. */
  note?: string;
}

interface BranchStockBreakdownProps {
  entries: BranchStockEntry[];
  /** Đơn vị hiển thị sau con số, ví dụ "sp" hoặc "combo". */
  unit: string;
  title?: string;
  /** Dòng tổng ở cuối, ví dụ "Tổng toàn chuỗi: 12 combo". */
  totalLabel?: string;
  className?: string;
}

/**
 * Bảng tồn kho theo từng chi nhánh (issue #90, #91): giúp admin thấy cửa hàng nào còn bao nhiêu,
 * cửa hàng nào đã hết, trước khi đặt số suất cho combo / Giờ Vàng.
 */
export function BranchStockBreakdown({ entries, unit, title, totalLabel, className = "" }: BranchStockBreakdownProps) {
  if (entries.length === 0) return null;
  const fmt = (v: number) => v.toLocaleString("vi-VN");

  return (
    <div className={`rounded-xl border border-border bg-surface-soft/50 p-3 space-y-2 ${className}`}>
      {title && (
        <div className="flex items-center gap-1.5 text-[11px] font-bold text-foreground">
          <Store className="w-3.5 h-3.5 text-primary" />
          <span>{title}</span>
        </div>
      )}
      <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
        {entries.map((e) => {
          const out = e.value <= 0;
          return (
            <li
              key={e.id}
              className={`flex items-start justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-[11px] ${
                out ? "border-rose-200 bg-rose-50 text-rose-700" : "border-border bg-surface text-foreground"
              }`}
            >
              <span className="min-w-0">
                <span className="block truncate font-medium" title={e.name}>
                  {e.name}
                </span>
                {e.note && <span className="block truncate text-[10px] text-muted">{e.note}</span>}
              </span>
              <span className="shrink-0 font-mono font-semibold tabular-nums">
                {out ? "Hết hàng" : `${fmt(e.value)} ${unit}`}
              </span>
            </li>
          );
        })}
      </ul>
      {totalLabel && <p className="text-[11px] text-muted">{totalLabel}</p>}
    </div>
  );
}
