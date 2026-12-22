import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Check, LayoutGrid, Search, X } from "lucide-react";

import { normalizeVietnamese } from "../../../lib/text";

interface CategoryPickerModalProps {
  isOpen: boolean;
  categories: { id: string; name: string }[];
  countByCategory: Map<string, number>;
  totalCount: number;
  selectedCategory: string | null;
  onSelect: (categoryId: string | null) => void;
  onClose: () => void;
}

/** Bảng chọn danh mục nhiều cột, có ô tìm không phân biệt dấu. */
export function CategoryPickerModal(props: CategoryPickerModalProps) {
  return createPortal(
    <AnimatePresence>{props.isOpen && <CategoryPickerPanel {...props} />}</AnimatePresence>,
    document.body
  );
}

function CategoryPickerPanel({
  categories,
  countByCategory,
  totalCount,
  selectedCategory,
  onSelect,
  onClose,
}: CategoryPickerModalProps) {
  const [search, setSearch] = useState("");
  const shouldReduceMotion = useReducedMotion();
  const panelRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  // Mở: đưa con trỏ vào ô tìm, khoá cuộn trang nền, giữ phím Tab trong bảng. Đóng: trả con trỏ về nút đã mở.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    searchRef.current?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onCloseRef.current();
        return;
      }
      if (e.key !== "Tab" || !panelRef.current) return;
      const focusable = panelRef.current.querySelectorAll<HTMLElement>("button, input");
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
      opener?.focus();
    };
  }, []);

  const query = normalizeVietnamese(search.trim());
  const matches = useMemo(
    () => (query ? categories.filter((c) => normalizeVietnamese(c.name).includes(query)) : categories),
    [categories, query]
  );

  const hidden = shouldReduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 12 };

  const renderOption = (id: string | null, name: string, count: number) => {
    const isSelected = selectedCategory === id;
    return (
      <button
        key={id ?? "all"}
        type="button"
        aria-pressed={isSelected}
        onClick={() => onSelect(id)}
        className={`text-left px-3.5 py-3 rounded-2xl border transition-all flex items-center justify-between gap-2 cursor-pointer ${
          isSelected
            ? "bg-primary-tint text-primary-dark font-bold border-primary/40 shadow-xs"
            : "bg-surface hover:bg-surface-soft text-foreground border-border/80 hover:border-primary/30"
        }`}
      >
        <span className="text-xs sm:text-[13px] leading-snug line-clamp-2">{name}</span>
        <span className="flex items-center gap-1 shrink-0">
          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-surface-soft text-muted">{count}</span>
          {isSelected && <Check className="w-3.5 h-3.5 text-primary" aria-hidden="true" />}
        </span>
      </button>
    );
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        className="fixed inset-0 bg-black/45 backdrop-blur-xs"
      />
      <motion.div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="category-picker-title"
        initial={hidden}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={hidden}
        transition={{ duration: 0.18, ease: "easeOut" }}
        className="relative z-10 w-full max-w-3xl bg-surface rounded-3xl border border-border shadow-2xl overflow-hidden flex flex-col max-h-[82vh]"
      >
        <div className="px-5 py-4 border-b border-border flex items-center justify-between gap-3 bg-surface-soft/50">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-primary-tint flex items-center justify-center text-primary">
              <LayoutGrid className="w-4 h-4" aria-hidden="true" />
            </div>
            <div>
              <h2 id="category-picker-title" className="text-sm sm:text-base font-bold text-foreground">
                Tất cả danh mục ({categories.length})
              </h2>
              <p className="text-[11px] text-muted">Chọn một danh mục để lọc sản phẩm</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng bảng chọn danh mục"
            className="w-8 h-8 rounded-full bg-surface border border-border flex items-center justify-center text-muted hover:text-foreground hover:bg-surface-soft transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 pt-4 pb-3 border-b border-border/60">
          <div className="relative">
            <Search
              className="w-4 h-4 text-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              ref={searchRef}
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Tìm danh mục"
              placeholder="Tìm danh mục, ví dụ: đồ uống, snack, sữa"
              className="w-full pl-10 pr-9 py-2.5 text-xs sm:text-sm rounded-2xl bg-surface-soft border border-border focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 text-foreground placeholder:text-muted"
            />
            {search && (
              <button
                type="button"
                aria-label="Xoá từ khoá"
                onClick={() => {
                  setSearch("");
                  searchRef.current?.focus();
                }}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-foreground"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="p-5 overflow-y-auto flex-1">
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
            {!query && renderOption(null, "Tất cả danh mục", totalCount)}
            {matches.map((c) => renderOption(c.id, c.name, countByCategory.get(c.id) || 0))}
          </div>
          {matches.length === 0 && (
            <p role="status" className="py-10 text-center text-xs text-muted">
              Không tìm thấy danh mục phù hợp với &ldquo;{search}&rdquo;.
            </p>
          )}
        </div>
      </motion.div>
    </div>
  );
}
