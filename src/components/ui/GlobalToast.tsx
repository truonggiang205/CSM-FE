import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { CheckCircle2, AlertCircle, Info, X } from "lucide-react";
import { useToastStore, ToastType } from "../../store/useToastStore";

const TOAST_STYLES: Record<
  ToastType,
  { wrap: string; icon: React.ComponentType<{ className?: string }> }
> = {
  success: {
    wrap: "bg-emerald-600 text-white border-emerald-500/40",
    icon: CheckCircle2,
  },
  error: {
    wrap: "bg-danger text-white border-danger/40",
    icon: AlertCircle,
  },
  info: {
    wrap: "bg-foreground text-surface border-border/40",
    icon: Info,
  },
};

/** `topClass`: trang cửa hàng đẩy thông báo xuống dưới header để không che giỏ hàng và tài khoản. */
export function GlobalToast({ topClass = "top-5" }: { topClass?: string }) {
  const { toasts, dismissToast } = useToastStore();
  const reduced = Boolean(useReducedMotion());

  return (
    <div
      aria-live="polite"
      aria-atomic="false"
      className={`fixed ${topClass} right-5 z-[100] flex flex-col gap-2.5 max-w-sm w-[calc(100vw-2.5rem)] pointer-events-none`}
    >
      <AnimatePresence initial={false}>
        {toasts.map((item) => {
          const meta = TOAST_STYLES[item.type];
          const Icon = meta.icon;
          return (
            <motion.div
              key={item.id}
              role={item.type === "error" ? "alert" : "status"}
              initial={reduced ? { opacity: 0 } : { opacity: 0, y: -12, scale: 0.96 }}
              animate={reduced ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
              exit={reduced ? { opacity: 0 } : { opacity: 0, x: 24, scale: 0.96 }}
              transition={{ duration: 0.2, ease: "easeOut" }}
              className={`pointer-events-auto flex items-start gap-2.5 px-4 py-3 rounded-2xl border shadow-xl text-xs font-semibold overflow-hidden ${meta.wrap}`}
            >
              <Icon className="w-4 h-4 shrink-0 mt-0.5" />
              <span
                className="flex-1 min-w-0 leading-relaxed break-words [overflow-wrap:anywhere] line-clamp-3"
                title={item.message}
              >
                {item.message}
              </span>
              <button
                type="button"
                onClick={() => dismissToast(item.id)}
                aria-label="Đóng thông báo"
                className="p-0.5 rounded-lg opacity-80 hover:opacity-100 hover:bg-white/15 transition-colors cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
