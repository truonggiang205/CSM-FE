import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, Filter } from "lucide-react";

export interface FilterSelectOption<T extends string = string> {
  value: T;
  label: string;
}

export interface FilterSelectProps<T extends string = string> {
  value: T;
  options: readonly FilterSelectOption<T>[];
  onChange: (value: T) => void;
  ariaLabel: string;
  icon?: React.ReactNode;
  align?: "left" | "right";
  className?: string;
}

/**
 * Custom dropdown cho thanh lọc: tự co dãn theo độ dài nhãn đang chọn
 * và menu mở rộng theo nội dung dài nhất để không bị cắt/khuất chữ.
 */
export function FilterSelect<T extends string = string>({
  value,
  options,
  onChange,
  ariaLabel,
  icon,
  align = "left",
  className = "",
}: FilterSelectProps<T>) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onOutside);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onOutside);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const current = options.find((o) => o.value === value) ?? options[0];

  return (
    <div ref={rootRef} className={`relative w-full sm:w-auto shrink-0 ${className}`}>
      <button
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="w-full sm:w-auto h-10 px-3 rounded-xl border border-border bg-surface hover:bg-surface-soft text-xs font-bold text-foreground flex items-center justify-between gap-2.5 whitespace-nowrap transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-primary/25"
      >
        <span className="flex items-center gap-2 whitespace-nowrap">
          {icon ?? <Filter className="w-3.5 h-3.5 text-muted shrink-0" />}
          <span>{current?.label ?? ""}</span>
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-muted shrink-0 transition-transform ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {open && (
        <ul
          role="listbox"
          className={`absolute ${
            align === "right" ? "right-0" : "left-0"
          } z-40 mt-1.5 min-w-full w-max max-w-[320px] rounded-xl border border-border bg-surface shadow-modal py-1 max-h-64 overflow-y-auto`}
        >
          {options.map((opt) => {
            const isSelected = opt.value === value;
            return (
              <li
                key={opt.value}
                role="option"
                aria-selected={isSelected}
                onMouseDown={(e) => {
                  e.preventDefault();
                  onChange(opt.value);
                  setOpen(false);
                }}
                className={`px-3 py-2 text-xs flex items-center justify-between gap-3 whitespace-nowrap cursor-pointer transition-colors ${
                  isSelected
                    ? "bg-primary-tint/60 font-bold text-primary-dark"
                    : "font-medium text-foreground hover:bg-primary-tint/40"
                }`}
              >
                <span>{opt.label}</span>
                {isSelected && <Check className="w-3.5 h-3.5 text-primary shrink-0" />}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
