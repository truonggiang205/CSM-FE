import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import {
  Image as ImageIcon,
  LayoutGrid,
  ExternalLink,
  CheckCircle2,
  Megaphone,
  Rows3,
  Lock,
  Clock,
} from "lucide-react";
import { Link } from "react-router-dom";
import { useAuthStore } from "../../../store/useAuthStore";
import { PageHeader } from "../../../components/admin/PageHeader";
import { branchApi } from "../../../api/branchApi";
import { GLOBAL_SCOPE, HOME_SECTION_TYPES, storefrontApi } from "../../../api/storefrontApi";
import { GreetingManager } from "../components/GreetingManager";
import { BannerManager } from "../components/BannerManager";
import { SectionManager } from "../components/SectionManager";
import { AnnouncementManager } from "../components/AnnouncementManager";
import { LayoutManager } from "../components/LayoutManager";

type Tab = "greeting" | "banners" | "sections" | "announcements" | "layout";

const TABS: { key: Tab; label: string; hint: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { key: "greeting", label: "Banner chào", hint: "Lời chào và 4 sản phẩm đầu trang, theo khung giờ", icon: Clock },
  { key: "banners", label: "Banner", hint: "Slider, trang sản phẩm, giỏ hàng, popup", icon: ImageIcon },
  { key: "sections", label: "Khối sản phẩm", hint: "Giờ vàng, CSM Picks, Mới lên kệ", icon: LayoutGrid },
  { key: "announcements", label: "Thanh thông báo", hint: "Dòng chữ chạy trên cùng", icon: Megaphone },
  { key: "layout", label: "Bố cục", hint: "Thứ tự và ẩn/hiện các khối", icon: Rows3 },
];

export function AdminStorefrontPage() {
  const { user } = useAuthStore();
  const isAdmin = user?.role === "ADMIN";
  const managerBranchId = user?.branch_id || "";

  const [tab, setTab] = useState<Tab>("greeting");
  const [scope, setScope] = useState<string>(isAdmin ? GLOBAL_SCOPE : managerBranchId);
  const [toast, setToast] = useState<string | null>(null);

  const { data: branches = [] } = useQuery({
    queryKey: ["branches"],
    queryFn: branchApi.getBranches,
    staleTime: 60_000,
  });

  // Tóm tắt những gì khách của phạm vi này đang thấy (cùng API trang chủ dùng)
  const { data: live, refetch: refetchLive } = useQuery({
    queryKey: ["storefront", "admin-overview", scope],
    queryFn: () => storefrontApi.getHome(scope === GLOBAL_SCOPE ? null : scope),
    enabled: !!scope,
  });

  useEffect(() => {
    if (!isAdmin) setScope(managerBranchId);
  }, [isAdmin, managerBranchId]);

  useEffect(() => {
    if (!toast) return;
    refetchLive();
    const t = setTimeout(() => setToast(null), 2500);
    return () => clearTimeout(t);
  }, [toast, refetchLive]);

  const scopeLabel = useMemo(() => {
    if (scope === GLOBAL_SCOPE) return "Toàn chuỗi";
    return branches.find((b) => b.id === scope)?.name || scope;
  }, [scope, branches]);

  const stats = useMemo(() => {
    if (!live) return null;
    const allBanners = [...live.banners, ...live.placements.PRODUCTS_TOP, ...live.placements.CART, ...live.placements.POPUP];
    return {
      banners: allBanners.length,
      announcements: live.announcements.length,
      sections: HOME_SECTION_TYPES.filter((t) => live.sections[t]).length,
      hiddenBlocks: live.layout ? live.layout.filter((b) => !b.visible).length : 0,
      customLayout: !!live.layout,
    };
  }, [live]);

  if (!isAdmin && !managerBranchId) {
    return (
      <div className="p-6 rounded-3xl border border-border bg-surface text-sm text-muted">
        Tài khoản quản lý của bạn chưa được gán chi nhánh nên chưa thể tùy chỉnh trang chủ.
      </div>
    );
  }

  const tabCount: Record<Tab, string | null> = {
    greeting: null,
    banners: stats ? `${stats.banners}` : null,
    sections: stats ? `${stats.sections}/3` : null,
    announcements: stats ? `${stats.announcements}` : null,
    layout: stats ? (stats.hiddenBlocks > 0 ? `${stats.hiddenBlocks} ẩn` : stats.customLayout ? "Riêng" : null) : null,
  };

  return (
    <div className="space-y-4">
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            className="fixed top-6 right-6 z-[60] p-3.5 pr-5 rounded-2xl bg-emerald-600 text-white shadow-xl flex items-center gap-2.5 text-xs font-semibold"
            role="status"
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-100" />
            <span>{toast}</span>
          </motion.div>
        )}
      </AnimatePresence>

      <PageHeader
        title="Giao diện trang chủ"
        subtitle={
          scope === GLOBAL_SCOPE
            ? "Áp dụng cho mọi chi nhánh"
            : `Chỉ khách của ${scopeLabel} thấy · nội dung toàn chuỗi hiện sau`
        }
        actions={
          <>
            {isAdmin ? (
              <select
                value={scope}
                onChange={(e) => setScope(e.target.value)}
                className="h-9 px-3 rounded-xl border border-border bg-surface text-sm font-semibold text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 cursor-pointer max-w-[220px]"
                data-testid="storefront-scope"
                aria-label="Chọn phạm vi áp dụng"
              >
                <option value={GLOBAL_SCOPE}>Toàn chuỗi</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            ) : (
              <span className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-border bg-surface-soft text-sm font-semibold text-foreground">
                {scopeLabel}
                <Lock className="w-3.5 h-3.5 text-muted" aria-label="Quản lý chỉ chỉnh được chi nhánh của mình" />
              </span>
            )}
            <Link
              to="/"
              target="_blank"
              className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl border border-border bg-surface text-sm font-semibold text-foreground hover:border-primary/40 hover:text-primary-dark shrink-0"
            >
              <ExternalLink className="w-4 h-4" />
              Xem trang khách
            </Link>
          </>
        }
      />

      <div
        className="flex gap-1 p-1 rounded-2xl bg-surface-soft border border-border overflow-x-auto"
        role="tablist"
        aria-label="Mục tùy chỉnh"
        data-testid="storefront-overview"
      >
        {TABS.map(({ key, label, hint, icon: Icon }) => {
          const active = tab === key;
          return (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={active}
              title={hint}
              onClick={() => setTab(key)}
              className={`flex flex-1 items-center justify-center gap-2 px-3 py-2 rounded-xl text-sm font-semibold whitespace-nowrap transition-all ${
                active ? "bg-surface text-foreground shadow-xs" : "text-muted hover:text-foreground"
              }`}
            >
              <Icon className={`w-4 h-4 ${active ? "text-primary" : ""}`} />
              {label}
              {tabCount[key] && (
                <span className={`text-[11px] px-1.5 rounded-full ${active ? "bg-primary-tint text-primary-dark" : "bg-surface border border-border"}`}>
                  {tabCount[key]}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div role="tabpanel">
        {tab === "greeting" && (
          <GreetingManager key={`g-${scope}`} scope={scope} isGlobalScope={scope === GLOBAL_SCOPE} onNotify={setToast} />
        )}
        {tab === "banners" && <BannerManager key={`b-${scope}`} scope={scope} onNotify={setToast} />}
        {tab === "sections" && (
          <SectionManager key={`s-${scope}`} scope={scope} isGlobalScope={scope === GLOBAL_SCOPE} onNotify={setToast} />
        )}
        {tab === "announcements" && <AnnouncementManager key={`a-${scope}`} scope={scope} onNotify={setToast} />}
        {tab === "layout" && (
          <LayoutManager key={`l-${scope}`} scope={scope} isGlobalScope={scope === GLOBAL_SCOPE} onNotify={setToast} />
        )}
      </div>
    </div>
  );
}
