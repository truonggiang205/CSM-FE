import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
} from "lucide-react";

export interface PaginationProps {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
  onPageSizeChange?: (size: number) => void;
  pageSizeOptions?: number[];
  /** Giữ lại để tương thích ngược với các màn hình cũ (không bắt buộc). */
  unit?: string;
  className?: string;
}

const DEFAULT_PAGE_SIZE_OPTIONS = [10, 20, 50];

/**
 * Thanh phân trang dùng chung cho toàn hệ thống.
 * - Trái: Dropdown hiển thị phạm vi "1-10 trong 50" và chọn số dòng mỗi trang (10 / 20 / 50 dòng / trang).
 * - Phải: Điều hướng << < [input trang] trên N > >>.
 */
export function Pagination({
  page,
  pageSize,
  total,
  onPageChange,
  onPageSizeChange,
  pageSizeOptions = DEFAULT_PAGE_SIZE_OPTIONS,
  className = "",
}: PaginationProps) {
  const safePageSize = Math.max(1, pageSize);
  const totalPages = Math.max(1, Math.ceil(total / safePageSize));
  const current = Math.min(Math.max(1, page), totalPages);

  const [inputValue, setInputValue] = useState(String(current));
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuPos, setMenuPos] = useState<{
    top: number;
    left: number;
    minWidth: number;
    openUpward: boolean;
  } | null>(null);

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  // Đồng bộ ô nhập trang khi trang hiện tại thay đổi từ bên ngoài
  useEffect(() => {
    setInputValue(String(current));
  }, [current]);

  // Tính toán vị trí dropdown portal (tự lật lên nếu gần cuối màn hình)
  useEffect(() => {
    if (!menuOpen) return;

    const updatePosition = () => {
      const el = triggerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const estimatedMenuHeight = pageSizeOptions.length * 36 + 16;
      const spaceBelow = window.innerHeight - rect.bottom;
      const openUpward = spaceBelow < estimatedMenuHeight && rect.top > estimatedMenuHeight;

      setMenuPos({
        top: openUpward ? rect.top - 6 : rect.bottom + 6,
        left: Math.max(8, Math.min(rect.left, window.innerWidth - Math.max(rect.width, 152) - 8)),
        minWidth: Math.max(rect.width, 148),
        openUpward,
      });
    };

    updatePosition();

    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current &&
        !triggerRef.current.contains(target) &&
        menuRef.current &&
        !menuRef.current.contains(target)
      ) {
        setMenuOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenuOpen(false);
        triggerRef.current?.focus();
      }
    };

    const handleScrollOrResize = () => {
      updatePosition();
    };

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("scroll", handleScrollOrResize, true);
    window.addEventListener("resize", handleScrollOrResize);

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("scroll", handleScrollOrResize, true);
      window.removeEventListener("resize", handleScrollOrResize);
    };
  }, [menuOpen, pageSizeOptions.length]);

  if (total === 0) return null;

  const from = (current - 1) * safePageSize + 1;
  const to = Math.min(total, current * safePageSize);
  const rangeLabel = `${from}-${to} trong ${total}`;

  const isFirstPage = current <= 1;
  const isLastPage = current >= totalPages;

  const commitPageInput = () => {
    const trimmed = inputValue.trim();
    if (!/^\d+$/.test(trimmed)) {
      setInputValue(String(current));
      return;
    }
    const parsed = Number.parseInt(trimmed, 10);
    if (Number.isNaN(parsed) || parsed < 1 || parsed > totalPages) {
      setInputValue(String(current));
      return;
    }
    if (parsed !== current) {
      onPageChange(parsed);
    } else {
      setInputValue(String(current));
    }
  };

  const handleSelectPageSize = (size: number) => {
    setMenuOpen(false);
    if (size !== safePageSize && onPageSizeChange) {
      onPageSizeChange(size);
    }
  };

  const navBtnClass =
    "w-8 h-8 inline-flex items-center justify-center rounded-lg border border-transparent text-muted hover:text-foreground hover:bg-surface-soft hover:border-border transition-colors disabled:opacity-35 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:border-transparent disabled:hover:text-muted";

  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-3 text-xs select-none ${className}`}
    >
      {/* Khu vực bên trái: Dropdown phạm vi bản ghi + chọn số dòng/trang */}
      <div className="flex items-center">
        {onPageSizeChange ? (
          <>
            <button
              ref={triggerRef}
              type="button"
              aria-haspopup="listbox"
              aria-expanded={menuOpen}
              aria-label={`Hiển thị ${rangeLabel}, chọn số dòng mỗi trang`}
              onClick={() => setMenuOpen((prev) => !prev)}
              className="inline-flex items-center gap-2 h-8 px-3 rounded-lg bg-surface-soft border border-border/80 text-foreground font-medium tabular-nums hover:bg-border/35 hover:border-primary/40 transition-colors"
            >
              <span>{rangeLabel}</span>
              <ChevronDown
                className={`w-3.5 h-3.5 text-muted transition-transform duration-150 ${
                  menuOpen ? "rotate-180 text-primary" : ""
                }`}
              />
            </button>

            {menuOpen &&
              menuPos &&
              typeof document !== "undefined" &&
              createPortal(
                <div
                  ref={menuRef}
                  role="listbox"
                  aria-label="Số lượng bản ghi mỗi trang"
                  style={{
                    position: "fixed",
                    top: menuPos.top,
                    left: menuPos.left,
                    minWidth: menuPos.minWidth,
                    transform: menuPos.openUpward ? "translateY(-100%)" : undefined,
                  }}
                  className="z-[9999] rounded-xl border border-border bg-surface p-1 shadow-card-hover"
                >
                  {pageSizeOptions.map((option) => {
                    const isSelected = option === safePageSize;
                    return (
                      <button
                        key={option}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        onClick={() => handleSelectPageSize(option)}
                        className={`w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-lg text-xs transition-colors ${
                          isSelected
                            ? "bg-primary-tint text-primary-dark font-semibold"
                            : "text-foreground hover:bg-surface-soft font-medium"
                        }`}
                      >
                        <span>{option} dòng / trang</span>
                        {isSelected && <Check className="w-3.5 h-3.5 text-primary shrink-0" />}
                      </button>
                    );
                  })}
                </div>,
                document.body
              )}
          </>
        ) : (
          <div className="inline-flex items-center h-8 px-3 rounded-lg bg-surface-soft border border-border/80 text-foreground font-medium tabular-nums">
            {rangeLabel}
          </div>
        )}
      </div>

      {/* Khu vực bên phải: Điều hướng trang << < [current] of totalPages > >> */}
      <nav className="flex items-center gap-1" aria-label="Phân trang">
        <button
          type="button"
          aria-label="Trang đầu tiên"
          title="Trang đầu tiên"
          disabled={isFirstPage}
          onClick={() => onPageChange(1)}
          className={navBtnClass}
        >
          <ChevronsLeft className="w-4 h-4" />
        </button>

        <button
          type="button"
          aria-label="Trang trước"
          title="Trang trước"
          disabled={isFirstPage}
          onClick={() => onPageChange(Math.max(1, current - 1))}
          className={navBtnClass}
        >
          <ChevronLeft className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-2 px-1">
          <input
            type="text"
            inputMode="numeric"
            aria-label="Số trang hiện tại"
            value={inputValue}
            onChange={(e) => {
              const digitsOnly = e.target.value.replace(/[^\d]/g, "");
              setInputValue(digitsOnly);
            }}
            onBlur={commitPageInput}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                commitPageInput();
                e.currentTarget.blur();
              } else if (e.key === "Escape") {
                e.preventDefault();
                setInputValue(String(current));
                e.currentTarget.blur();
              }
            }}
            onFocus={(e) => e.currentTarget.select()}
            className="w-11 h-8 px-1.5 text-center rounded-lg border border-border bg-surface text-xs font-semibold text-foreground tabular-nums transition-colors hover:border-primary/50 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
          />
          <span className="text-muted font-medium whitespace-nowrap tabular-nums">
            trên {totalPages}
          </span>
        </div>

        <button
          type="button"
          aria-label="Trang tiếp theo"
          title="Trang tiếp theo"
          disabled={isLastPage}
          onClick={() => onPageChange(Math.min(totalPages, current + 1))}
          className={navBtnClass}
        >
          <ChevronRight className="w-4 h-4" />
        </button>

        <button
          type="button"
          aria-label="Trang cuối cùng"
          title="Trang cuối cùng"
          disabled={isLastPage}
          onClick={() => onPageChange(totalPages)}
          className={navBtnClass}
        >
          <ChevronsRight className="w-4 h-4" />
        </button>
      </nav>
    </div>
  );
}

/** Cắt một trang dữ liệu từ danh sách đầy đủ. */
export function paginate<T>(list: T[], page: number, pageSize: number): T[] {
  const safeSize = Math.max(1, pageSize);
  const totalPages = Math.max(1, Math.ceil(list.length / safeSize));
  const current = Math.min(Math.max(1, page), totalPages);
  return list.slice((current - 1) * safeSize, current * safeSize);
}
