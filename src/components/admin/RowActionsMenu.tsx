import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MoreHorizontal } from "lucide-react";

export interface RowAction {
  label: string;
  onClick: () => void;
  icon?: React.ComponentType<{ className?: string }>;
  danger?: boolean;
  disabled?: boolean;
  hidden?: boolean;
}

interface RowActionsMenuProps {
  actions: RowAction[];
  /** Nhãn cho trình đọc màn hình, ví dụ "Thao tác khác cho đơn #ab12" */
  label?: string;
  className?: string;
}

const MENU_WIDTH = 240;

/**
 * Nút "···" mở menu các thao tác phụ của một dòng.
 * Menu render qua portal + position: fixed nên không bị bảng (overflow) cắt mất.
 */
export function RowActionsMenu({ actions, label = "Thao tác khác", className = "" }: RowActionsMenuProps) {
  const visible = actions.filter((a) => !a.hidden);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number; up: boolean }>({ top: 0, left: 0, up: false });
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!open || !btnRef.current) return;
    const r = btnRef.current.getBoundingClientRect();
    const estHeight = visible.length * 36 + 12;
    const up = r.bottom + estHeight + 8 > window.innerHeight && r.top > estHeight;
    const left = Math.max(8, Math.min(r.right - MENU_WIDTH, window.innerWidth - MENU_WIDTH - 8));
    setPos({ top: up ? r.top - 4 : r.bottom + 4, left, up });
  }, [open, visible.length]);

  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      const t = e.target as Node;
      if (menuRef.current?.contains(t) || btnRef.current?.contains(t)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        btnRef.current?.focus();
      }
    };
    const onScroll = () => setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("touchstart", close);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onScroll);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("touchstart", close);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onScroll);
    };
  }, [open]);

  useEffect(() => {
    if (open) menuRef.current?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();
  }, [open, pos]);

  if (visible.length === 0) return null;

  const firstDanger = visible.findIndex((a) => a.danger);

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((o) => !o);
        }}
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={open}
        className={`inline-flex items-center justify-center w-8 h-8 rounded-lg text-muted hover:text-foreground hover:bg-surface-soft border border-transparent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${
          open ? "bg-surface-soft border-border text-foreground" : ""
        } ${className}`}
      >
        <MoreHorizontal className="w-4 h-4" />
      </button>
      {open &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            aria-label={label}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
              e.preventDefault();
              const items = Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? []);
              const i = items.indexOf(document.activeElement as HTMLButtonElement);
              const next = e.key === "ArrowDown" ? (i + 1) % items.length : (i - 1 + items.length) % items.length;
              items[next]?.focus();
            }}
            style={{
              position: "fixed",
              top: pos.top,
              left: pos.left,
              width: MENU_WIDTH,
              transform: pos.up ? "translateY(-100%)" : undefined,
            }}
            className="z-[130] bg-surface border border-border rounded-xl shadow-xl p-1 text-sm"
          >
            {visible.map((a, i) => {
              const Icon = a.icon;
              return (
                <div key={a.label}>
                  {i === firstDanger && i > 0 && <div className="my-1 border-t border-border" role="separator" />}
                  <button
                    type="button"
                    role="menuitem"
                    disabled={a.disabled}
                    onClick={() => {
                      setOpen(false);
                      a.onClick();
                    }}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-left font-medium transition-colors disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none ${
                      a.danger
                        ? "text-danger-dark hover:bg-danger-pastel focus-visible:bg-danger-pastel"
                        : "text-foreground hover:bg-surface-soft focus-visible:bg-surface-soft"
                    }`}
                  >
                    {Icon && <Icon className="w-4 h-4 shrink-0 opacity-80" />}
                    <span className="truncate">{a.label}</span>
                  </button>
                </div>
              );
            })}
          </div>,
          document.body
        )}
    </>
  );
}
