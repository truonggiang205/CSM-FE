import { useEffect, useId, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  Bell,
  CheckCheck,
  CircleCheck,
  CreditCard,
  PackageCheck,
  ShoppingBag,
  Truck,
  XCircle,
  Undo2,
  type LucideIcon,
} from "lucide-react";
import { notificationApi, timeAgoVN, type AppNotification } from "../../api/notificationApi";
import { cn } from "../../lib/utils";

/** Hỏi lại số thông báo mới mỗi 30 giây (chỉ khi tab đang mở) */
const POLL_INTERVAL_MS = 30_000;
const QUERY_KEY = ["notifications", "my"] as const;

const TYPE_STYLE: Record<string, { icon: LucideIcon; className: string }> = {
  ORDER_CREATED: { icon: ShoppingBag, className: "bg-primary-tint text-primary-dark" },
  ORDER_CONFIRMED: { icon: CircleCheck, className: "bg-info-pastel text-info-dark" },
  ORDER_PAID: { icon: CreditCard, className: "bg-success-pastel text-success-dark" },
  ORDER_DELIVERING: { icon: Truck, className: "bg-warning-pastel text-warning-dark" },
  ORDER_SHIPPED: { icon: PackageCheck, className: "bg-success-pastel text-success-dark" },
  ORDER_DELIVERY_FAILED: { icon: Undo2, className: "bg-warning-pastel text-warning-dark" },
  ORDER_CANCELLED: { icon: XCircle, className: "bg-danger-pastel text-danger-dark" },
};

/**
 * Chuông thông báo trên header cửa hàng: số chưa đọc, danh sách 10 thông báo mới nhất,
 * bấm vào thông báo thì đánh dấu đã đọc và mở trang đơn hàng.
 */
export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const reduceMotion = useReducedMotion();

  const { data, isLoading, isError } = useQuery({
    queryKey: QUERY_KEY,
    queryFn: () => notificationApi.getMy(10),
    refetchInterval: POLL_INTERVAL_MS,
    staleTime: 10_000,
    retry: 1,
  });
  const items = data?.items ?? [];
  const unread = data?.unread ?? 0;

  const invalidate = () => queryClient.invalidateQueries({ queryKey: QUERY_KEY });
  const markRead = useMutation({ mutationFn: notificationApi.markRead, onSettled: invalidate });
  const markAll = useMutation({ mutationFn: notificationApi.markAllRead, onSettled: invalidate });

  // Bấm ra ngoài / Esc thì đóng
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const openNotification = (n: AppNotification) => {
    if (!n.is_read) markRead.mutate(n.id);
    setOpen(false);
    if (n.link) navigate(n.link);
  };

  const badge = unread > 9 ? "9+" : String(unread);

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => {
          // Mở bảng thì lấy dữ liệu mới nhất
          if (!open) invalidate();
          setOpen(!open);
        }}
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={unread > 0 ? `Thông báo (${unread} chưa đọc)` : "Thông báo"}
        className="relative h-10 w-10 min-h-[40px] min-w-[40px] flex items-center justify-center rounded-2xl text-foreground hover:bg-primary-tint/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer transition-colors"
      >
        <Bell className="w-5 h-5" />
        {unread > 0 && (
          <motion.span
            key={unread}
            initial={reduceMotion ? false : { scale: 0.6 }}
            animate={reduceMotion ? { scale: 1 } : { scale: [1, 1.3, 1] }}
            transition={{ duration: 0.3, ease: "easeOut" }}
            className="absolute -top-1 -right-1 flex h-5 min-w-[20px] px-1.5 items-center justify-center rounded-full bg-danger text-[11px] font-extrabold text-white shadow-sm ring-2 ring-surface"
          >
            {badge}
          </motion.span>
        )}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            id={panelId}
            role="dialog"
            aria-label="Thông báo"
            initial={reduceMotion ? false : { opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -6, scale: 0.98 }}
            transition={{ duration: 0.16, ease: "easeOut" }}
            className="fixed left-2 right-2 top-[64px] sm:absolute sm:left-auto sm:right-0 sm:top-[calc(100%+8px)] sm:w-[380px] z-50 rounded-2xl border border-border bg-surface shadow-xl overflow-hidden"
          >
            <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-border/70">
              <div>
                <p className="text-sm font-extrabold text-foreground">Thông báo</p>
                <p className="text-[11px] text-muted">
                  {unread > 0 ? `${unread} thông báo chưa đọc` : "Bạn đã xem hết thông báo"}
                </p>
              </div>
              {unread > 0 && (
                <button
                  type="button"
                  onClick={() => markAll.mutate()}
                  disabled={markAll.isPending}
                  className="flex items-center gap-1 text-[11px] font-bold text-primary-dark hover:bg-primary-tint/70 rounded-lg px-2 py-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-60"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  Đọc tất cả
                </button>
              )}
            </div>

            <div className="max-h-[min(420px,70vh)] overflow-y-auto overscroll-contain">
              {isLoading ? (
                <div className="space-y-2 p-4" aria-busy="true">
                  {[0, 1, 2].map((i) => (
                    <div key={i} className="h-14 rounded-xl bg-surface-soft animate-pulse" />
                  ))}
                </div>
              ) : isError ? (
                <p className="px-4 py-8 text-center text-xs text-muted">Chưa tải được thông báo, bạn thử lại sau nhé.</p>
              ) : items.length === 0 ? (
                <div className="px-4 py-10 text-center">
                  <Bell className="w-8 h-8 mx-auto text-muted/50" />
                  <p className="mt-2 text-xs font-semibold text-foreground">Chưa có thông báo nào</p>
                  <p className="mt-0.5 text-[11px] text-muted">Trạng thái đơn hàng sẽ được báo ở đây.</p>
                </div>
              ) : (
                <ul className="divide-y divide-border/60">
                  {items.map((n) => {
                    const style = TYPE_STYLE[n.type] ?? TYPE_STYLE.ORDER_CREATED;
                    const Icon = style.icon;
                    return (
                      <li key={n.id}>
                        <button
                          type="button"
                          onClick={() => openNotification(n)}
                          className={cn(
                            "w-full text-left flex gap-3 px-4 py-3 hover:bg-surface-soft focus-visible:outline-none focus-visible:bg-surface-soft transition-colors",
                            !n.is_read && "bg-primary-tint/25",
                          )}
                        >
                          <span
                            className={cn("mt-0.5 h-8 w-8 shrink-0 rounded-xl flex items-center justify-center", style.className)}
                          >
                            <Icon className="w-4 h-4" />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center gap-1.5">
                              <span className={cn("text-xs text-foreground truncate", n.is_read ? "font-semibold" : "font-extrabold")}>
                                {n.title}
                              </span>
                              {!n.is_read && <span className="h-2 w-2 rounded-full bg-primary shrink-0" aria-label="chưa đọc" />}
                            </span>
                            <span className="block text-[11px] leading-snug text-muted mt-0.5">{n.message}</span>
                            <span className="block text-[10px] text-muted mt-1">{timeAgoVN(n.created_at)}</span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
