import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  ChevronDown,
  Heart,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Package,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import type { Role, User } from "../../store/useAuthStore";
import { UserAvatar } from "../ui/UserAvatar";
import { cn } from "../../lib/utils";

/** Nhãn vai trò hiển thị ở đầu menu tài khoản */
const ROLE_INFO: Record<Role, { label: string; className: string }> = {
  ADMIN: { label: "Quản trị viên", className: "bg-accent-tint text-accent-dark border-accent/30" },
  BRANCH_MANAGER: { label: "Quản lý chi nhánh", className: "bg-info-pastel text-info-dark border-info/30" },
  STAFF: { label: "Nhân viên bán hàng", className: "bg-warning-pastel text-warning-dark border-warning/30" },
  CUSTOMER: { label: "Khách hàng", className: "bg-primary-tint text-primary-dark border-primary/30" },
};

/** Lối vào trang quản trị, đặt tên theo đúng công việc của từng vai trò */
const WORKSPACE_LINK: Partial<Record<Role, { label: string; hint: string }>> = {
  ADMIN: { label: "Khu vực quản trị", hint: "Toàn hệ thống" },
  BRANCH_MANAGER: { label: "Quản lý chi nhánh", hint: "Đơn, kho, nhân sự chi nhánh" },
  STAFF: { label: "Trang nhân viên", hint: "Xử lý đơn tại quầy" },
};

/** Độ trễ đóng menu khi rời chuột, để kịp di chuột từ nút xuống menu */
const HOVER_CLOSE_DELAY = 180;

interface MenuItem {
  to: string;
  label: string;
  hint?: string;
  icon: LucideIcon;
  highlight?: boolean;
}

interface AccountMenuProps {
  user: User | null;
  onLogout: () => void;
}

/**
 * Menu tài khoản trên header cửa hàng.
 * - Máy tính: rê chuột vào là xổ, rời chuột thì đóng; bấm cũng mở/đóng được.
 * - Điện thoại: chạm để mở, chạm ra ngoài để đóng.
 * - Bàn phím: Enter/Space/↓ mở và vào mục đầu, ↑/↓/Home/End di chuyển, Esc đóng và trả focus, Tab đi tiếp thì đóng.
 */
export function AccountMenu({ user, onLogout }: AccountMenuProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const closeTimer = useRef<number | null>(null);
  const focusOnOpen = useRef<"first" | "last" | null>(null);
  // Thời điểm menu vừa mở do rê chuột: cú bấm ngay sau đó là "bấm để mở", không được đóng lại
  const hoverOpenedAt = useRef(0);
  const location = useLocation();
  const menuId = useId();
  const reduceMotion = useReducedMotion();

  const displayName = user?.fullName || user?.name || user?.email?.split("@")[0] || "Tài khoản";
  const role = user?.role ?? "CUSTOMER";
  const roleInfo = ROLE_INFO[role] ?? ROLE_INFO.CUSTOMER;
  const workspace = WORKSPACE_LINK[role];

  const items: MenuItem[] = [
    ...(workspace
      ? [{ to: "/admin", label: workspace.label, hint: workspace.hint, icon: LayoutDashboard, highlight: true }]
      : []),
    { to: "/profile", label: "Hồ sơ cá nhân", icon: UserRound },
    { to: "/orders", label: "Đơn hàng của tôi", icon: Package },
    { to: "/wishlist", label: "Sản phẩm yêu thích", icon: Heart },
    { to: "/profile#doi-mat-khau", label: "Đổi mật khẩu", icon: KeyRound },
  ];

  const clearCloseTimer = () => {
    if (closeTimer.current !== null) {
      window.clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
  };

  const close = useCallback((returnFocus = false) => {
    setOpen(false);
    if (returnFocus) triggerRef.current?.focus();
  }, []);

  const getMenuItems = () =>
    Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);

  // Đổi trang thì đóng menu
  useEffect(() => {
    setOpen(false);
  }, [location.pathname, location.hash]);

  // Bấm/chạm ra ngoài thì đóng
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  // Mở bằng bàn phím thì đưa focus vào mục đầu/cuối
  useEffect(() => {
    if (!open || !focusOnOpen.current) return;
    const target = focusOnOpen.current;
    focusOnOpen.current = null;
    requestAnimationFrame(() => {
      const list = getMenuItems();
      (target === "first" ? list[0] : list[list.length - 1])?.focus();
    });
  }, [open]);

  useEffect(() => clearCloseTimer, []);

  const onPointerEnter = (e: React.PointerEvent) => {
    if (e.pointerType !== "mouse") return;
    clearCloseTimer();
    if (!open) hoverOpenedAt.current = Date.now();
    setOpen(true);
  };

  const onPointerLeave = (e: React.PointerEvent) => {
    if (e.pointerType !== "mouse") return;
    clearCloseTimer();
    closeTimer.current = window.setTimeout(() => setOpen(false), HOVER_CLOSE_DELAY);
  };

  const onTriggerKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      focusOnOpen.current = "first";
      if (open) getMenuItems()[0]?.focus();
      else setOpen(true);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      focusOnOpen.current = "last";
      if (open) { const list = getMenuItems(); list[list.length - 1]?.focus(); }
      else setOpen(true);
    } else if (e.key === "Escape" && open) {
      e.preventDefault();
      close(true);
    }
  };

  const onMenuKeyDown = (e: React.KeyboardEvent) => {
    const list = getMenuItems();
    const idx = list.indexOf(document.activeElement as HTMLElement);
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        list[(idx + 1) % list.length]?.focus();
        break;
      case "ArrowUp":
        e.preventDefault();
        list[(idx - 1 + list.length) % list.length]?.focus();
        break;
      case "Home":
        e.preventDefault();
        list[0]?.focus();
        break;
      case "End":
        e.preventDefault();
        list[list.length - 1]?.focus();
        break;
      case "Escape":
        e.preventDefault();
        close(true);
        break;
      case "Tab":
        setOpen(false);
        break;
    }
  };

  const itemClass =
    "w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold text-foreground text-left transition-colors hover:bg-surface-soft focus-visible:outline-none focus-visible:bg-surface-soft focus-visible:ring-2 focus-visible:ring-primary/40 cursor-pointer";

  return (
    <div ref={rootRef} className="relative shrink-0" onPointerEnter={onPointerEnter} onPointerLeave={onPointerLeave}>
      <button
        ref={triggerRef}
        type="button"
        data-testid="account-menu-trigger"
        onClick={() => {
          clearCloseTimer();
          if (open && Date.now() - hoverOpenedAt.current < 800) return;
          setOpen((v) => !v);
        }}
        onKeyDown={onTriggerKeyDown}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={`Tài khoản của ${displayName}`}
        className={cn(
          "flex items-center gap-2 rounded-2xl border transition-all cursor-pointer min-h-[40px]",
          "p-0.5 lg:p-1 lg:pl-1.5 lg:pr-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
          open
            ? "border-primary/40 bg-primary-tint/60 shadow-xs"
            : "border-border/70 hover:border-primary/30 hover:bg-surface-soft"
        )}
      >
        <UserAvatar
          avatarUrl={user?.avatarUrl}
          name={user?.fullName}
          email={user?.email}
          className="w-8 h-8 rounded-xl text-[11px]"
        />
        <span className="hidden lg:flex flex-col items-start leading-tight min-w-0">
          <span className="text-[10px] font-medium text-muted">Xin chào,</span>
          <span className="text-xs font-bold text-foreground truncate max-w-[110px]">{displayName}</span>
        </span>
        <ChevronDown
          className={cn("hidden lg:block w-4 h-4 text-muted transition-transform duration-200", open && "rotate-180")}
          aria-hidden="true"
        />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            ref={menuRef}
            id={menuId}
            role="menu"
            aria-label="Menu tài khoản"
            onKeyDown={onMenuKeyDown}
            initial={reduceMotion ? false : { opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduceMotion ? undefined : { opacity: 0, y: -4, scale: 0.98, transition: { duration: 0.12 } }}
            transition={{ duration: 0.16, ease: "easeOut" }}
            // pt-2 tạo "cầu nối" vô hình giữa nút và menu để rê chuột xuống không bị đóng
            className="absolute right-0 top-full pt-2 z-[70] w-[min(18rem,calc(100vw-1.5rem))] origin-top-right"
          >
            <div className="rounded-2xl border border-border bg-surface shadow-2xl shadow-black/10 overflow-hidden">
              {/* Thông tin tài khoản */}
              <div className="flex items-center gap-3 px-4 py-3.5 bg-surface-soft/70 border-b border-border/70">
                <UserAvatar
                  avatarUrl={user?.avatarUrl}
                  name={user?.fullName}
                  email={user?.email}
                  className="w-11 h-11 rounded-2xl text-sm"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-foreground truncate">{displayName}</p>
                  {user?.email && <p className="text-xs text-muted truncate">{user.email}</p>}
                  <span
                    className={cn(
                      "inline-block mt-1 text-[10px] font-bold px-2 py-0.5 rounded-full border",
                      roleInfo.className
                    )}
                  >
                    {roleInfo.label}
                  </span>
                </div>
              </div>

              <div className="p-1.5">
                {items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.to}
                      to={item.to}
                      role="menuitem"
                      tabIndex={-1}
                      onClick={() => setOpen(false)}
                      className={cn(itemClass, item.highlight && "mb-1 bg-pastel-mint/70 hover:bg-primary-tint")}
                    >
                      <span
                        className={cn(
                          "w-8 h-8 rounded-lg flex items-center justify-center shrink-0",
                          item.highlight ? "bg-primary text-white" : "bg-surface-soft text-primary"
                        )}
                      >
                        <Icon className="w-4 h-4" aria-hidden="true" />
                      </span>
                      <span className="flex flex-col min-w-0">
                        <span className={cn("truncate", item.highlight && "text-primary-dark")}>{item.label}</span>
                        {item.hint && <span className="text-[11px] font-medium text-muted truncate">{item.hint}</span>}
                      </span>
                    </Link>
                  );
                })}
              </div>

              <div className="p-1.5 border-t border-border/70">
                <button
                  type="button"
                  role="menuitem"
                  tabIndex={-1}
                  onClick={() => {
                    setOpen(false);
                    onLogout();
                  }}
                  className={cn(itemClass, "text-danger-dark hover:bg-danger-pastel/60 focus-visible:bg-danger-pastel/60")}
                >
                  <span className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 bg-danger-pastel/70">
                    <LogOut className="w-4 h-4" aria-hidden="true" />
                  </span>
                  Đăng xuất
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
