import React, { useState } from "react";
import { createPortal } from "react-dom";
import { AlertCircle, Tag, Ticket, X } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { AppliedVoucher, discountApi, VoucherItem, VoucherOrderItem } from "../../../api/discountApi";
import {
  formatDailyWindow,
  getEligibleItems,
  getVoucherGroups,
  getVoucherKind,
  isWithinDailyWindow,
  VOUCHER_GROUPS,
  VOUCHER_LIMITS,
  VOUCHER_RULE_TEXT,
} from "../../../lib/voucherConditions";
import { useAuthStore } from "../../../store/useAuthStore";
import { Button } from "../../../components/ui/Button";
import { Input } from "../../../components/ui/Input";
import { VoucherCard } from "./VoucherCard";

interface VoucherModalProps {
  isOpen: boolean;
  onClose: () => void;
  orderValue: number;
  /** Các món lẻ trong giỏ, để biết voucher theo sản phẩm / nhóm có dùng được không */
  items: VoucherOrderItem[];
  shippingFee: number;
  applied: AppliedVoucher[];
  isBusy: boolean;
  /** Trả về lý do nếu mã không dùng được, null nếu đã áp dụng */
  onAdd: (code: string, replaces?: string) => Promise<string | null>;
  onRemove: (code: string) => Promise<void>;
}

interface VoucherSection {
  title: string;
  vouchers: VoucherItem[];
}

const formatCurrency = (val: number) =>
  new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" }).format(val);

const sumOf = (items: VoucherOrderItem[]) => items.reduce((sum, i) => sum + i.amount, 0);

export function VoucherModal(props: VoucherModalProps) {
  // Mở lại là một lần chọn mới: ô nhập, thông báo lỗi và mục lọc trở về ban đầu
  return props.isOpen ? <VoucherDialog {...props} /> : null;
}

function VoucherDialog({ onClose, orderValue, items, shippingFee, applied, isBusy, onAdd, onRemove }: VoucherModalProps) {
  const { user } = useAuthStore();
  const [inputCode, setInputCode] = useState("");
  const [actionError, setActionError] = useState("");
  const [activeTab, setActiveTab] = useState("ALL");

  // Danh sách voucher còn hiệu lực từ server (đã lọc theo khách)
  const { data: vouchers = [], isLoading } = useQuery({
    queryKey: ["available-vouchers", user?.id],
    queryFn: () => discountApi.getAvailableVouchers(user?.id),
    // Mở lại là hỏi server: khách vừa đặt đơn xong thì mã đã dùng phải biến mất
    staleTime: 0,
  });

  const appliedByCode = new Map(applied.map((a) => [a.code, a]));
  const appliedItemVouchers = vouchers.filter((v) => appliedByCode.has(v.code) && getVoucherKind(v) === "ITEM");

  /** Loại chỉ dùng được 1 mã: chọn mã khác thì thay mã đang dùng */
  const replacedBy = (v: VoucherItem) => {
    const kind = getVoucherKind(v);
    return VOUCHER_LIMITS[kind] === 1 ? applied.find((a) => a.kind === kind && a.code !== v.code)?.code : undefined;
  };

  const getBlockedReason = (v: VoucherItem): string | null => {
    const kind = getVoucherKind(v);
    const eligibleItems = getEligibleItems(v, items);
    if (kind === "FREESHIP" && shippingFee <= 0) return "Đơn hàng đã được miễn phí giao hàng";
    if (kind === "ITEM" && eligibleItems.length === 0) return "Giỏ hàng chưa có sản phẩm được áp dụng";
    if (!isWithinDailyWindow(v)) return `Chỉ dùng được trong khung giờ ${formatDailyWindow(v)}`;
    const missing = Number(v.min_order_value) - (kind === "ITEM" ? sumOf(eligibleItems) : orderValue);
    if (missing > 0) {
      return kind === "ITEM"
        ? `Mua thêm ${formatCurrency(missing)} các món được áp dụng để dùng mã`
        : `Mua thêm ${formatCurrency(missing)} để dùng mã`;
    }
    if (kind !== "ITEM") return null;
    const overlapping = appliedItemVouchers.find((other) =>
      getEligibleItems(other, items).some((i) => eligibleItems.includes(i)),
    );
    if (overlapping) return `Trùng món với mã ${overlapping.code}. Bỏ mã đó nếu muốn dùng mã này`;
    if (applied.filter((a) => a.kind === "ITEM").length >= VOUCHER_LIMITS.ITEM) {
      return `Đã chọn đủ ${VOUCHER_LIMITS.ITEM} mã theo mặt hàng`;
    }
    return null;
  };

  const blockedReasons = new Map(vouchers.map((v) => [v.code, getBlockedReason(v)]));
  /** Mã đang chọn lên đầu, rồi tới mã dùng được, cuối cùng là mã chưa đủ điều kiện */
  const rank = (v: VoucherItem) => (appliedByCode.has(v.code) ? 0 : blockedReasons.get(v.code) ? 2 : 1);
  const isInCart = (v: VoucherItem) => getEligibleItems(v, items).length > 0;

  // Mục lọc: nhóm hàng có trong giỏ đứng trước, rồi sản phẩm chọn riêng, toàn đơn, freeship
  const tabs = new Map<string, string>();
  const categoryVouchers = vouchers.filter((v) => getVoucherKind(v) === "ITEM" && v.scope === "CATEGORY");
  const cartCategories = new Set(items.map((i) => i.categoryId));
  for (const inCart of [true, false]) {
    categoryVouchers.flatMap(getVoucherGroups).forEach((t) => cartCategories.has(t.id) === inCart && tabs.set(t.id, t.label));
  }
  const present = new Set(vouchers.flatMap(getVoucherGroups).map((t) => t.id));
  Object.values(VOUCHER_GROUPS).forEach((t) => present.has(t.id) && tabs.set(t.id, t.label));

  // Chia danh sách theo từng nhóm hàng; mã dùng chung cho nhiều nhóm chỉ hiện một lần
  const sectionsByTitle = new Map<string, VoucherItem[]>();
  for (const v of vouchers) {
    const groups = getVoucherGroups(v);
    if (activeTab !== "ALL" && !groups.some((t) => t.id === activeTab)) continue;
    const title = groups.map((t) => t.label).join(", ");
    sectionsByTitle.set(title, [...(sectionsByTitle.get(title) || []), v]);
  }
  const sectionRank = ({ vouchers: list }: VoucherSection) => {
    const kind = getVoucherKind(list[0]);
    if (kind === "ITEM") return list.some(isInCart) ? 0 : 3;
    return kind === "ORDER" ? 1 : 2;
  };
  const sections: VoucherSection[] = [...sectionsByTitle]
    .map(([title, list]) => ({ title, vouchers: [...list].sort((a, b) => rank(a) - rank(b)) }))
    .sort((a, b) => sectionRank(a) - sectionRank(b));

  const addCode = async (code: string): Promise<boolean> => {
    setActionError("");
    const known = vouchers.find((v) => v.code === code);
    const error = await onAdd(code, known && replacedBy(known));
    if (error) setActionError(error);
    return error === null;
  };

  const handleApplyCustomCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = inputCode.trim().toUpperCase();
    if (code && (await addCode(code))) setInputCode("");
  };

  const totalDiscount = applied.reduce((sum, a) => sum + a.discountAmount, 0);

  // Đưa ra ngoài khung trang để lớp nền phủ cả thanh thông báo và menu trên cùng
  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="voucher-modal-title"
    >
      <div
        className="relative w-full max-w-xl max-h-[88vh] bg-surface rounded-3xl shadow-2xl border border-border flex flex-col overflow-hidden animate-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-4 sm:px-5 border-b border-border flex items-start justify-between gap-3 shrink-0">
          <div className="space-y-1">
            <h3 id="voucher-modal-title" className="font-bold text-base sm:text-lg text-foreground">
              Chọn mã giảm giá CSM
            </h3>
            <p className="text-xs text-muted">{VOUCHER_RULE_TEXT}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 -mr-1 rounded-2xl text-muted hover:text-foreground hover:bg-surface-soft transition-colors cursor-pointer shrink-0"
            aria-label="Đóng"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-4 sm:px-5 py-3 border-b border-border/60 space-y-3 shrink-0">
          <form onSubmit={handleApplyCustomCode} className="flex gap-2">
            <div className="relative flex-1">
              <Tag className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                placeholder="Nhập mã voucher (VD: CSM20K)..."
                value={inputCode}
                onChange={(e) => setInputCode(e.target.value.toUpperCase())}
                className="pl-9 text-xs sm:text-sm uppercase font-mono font-bold bg-surface"
              />
            </div>
            <Button
              type="submit"
              disabled={isBusy || !inputCode.trim()}
              className="rounded-xl px-4 text-xs font-semibold shrink-0"
            >
              Áp dụng
            </Button>
          </form>

          {actionError && (
            <p role="alert" className="text-xs text-danger flex items-start gap-1.5">
              <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>{actionError}</span>
            </p>
          )}

          {tabs.size > 1 && (
            <div role="group" aria-label="Lọc voucher theo loại mặt hàng" className="flex gap-2 overflow-x-auto pb-1">
              {[["ALL", "Tất cả"], ...tabs].map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={activeTab === id}
                  onClick={() => setActiveTab(id)}
                  className={`h-8 px-3 rounded-xl border text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                    activeTab === id
                      ? "border-primary bg-primary-tint text-primary-dark"
                      : "border-border bg-surface text-foreground hover:bg-surface-soft"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="px-4 sm:px-5 py-4 overflow-y-auto space-y-5 flex-1">
          {isLoading ? (
            <div className="py-12 text-center space-y-2">
              <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin mx-auto" />
              <p className="text-xs text-muted">Đang tải danh sách voucher...</p>
            </div>
          ) : vouchers.length === 0 ? (
            <div className="py-10 text-center space-y-2 border border-dashed border-border rounded-2xl bg-surface-soft/40">
              <Ticket className="w-8 h-8 text-muted mx-auto stroke-1" />
              <p className="text-sm font-semibold text-foreground">Chưa có mã giảm giá nào</p>
              <p className="text-xs text-muted">Vui lòng quay lại sau hoặc nhập mã trực tiếp ở trên.</p>
            </div>
          ) : (
            sections.map((section) => (
              <section key={section.title} aria-label={section.title} className="space-y-2.5">
                <h4 className="text-sm font-bold text-foreground">{section.title}</h4>
                {section.vouchers.map((v) => (
                  <VoucherCard
                    key={v.id}
                    voucher={v}
                    applied={appliedByCode.get(v.code)}
                    blockedReason={blockedReasons.get(v.code) ?? null}
                    replaces={replacedBy(v)}
                    isBusy={isBusy}
                    onAdd={() => addCode(v.code)}
                    onRemove={() => {
                      setActionError("");
                      onRemove(v.code);
                    }}
                  />
                ))}
              </section>
            ))
          )}
        </div>

        <div className="px-4 sm:px-5 py-3 border-t border-border flex items-center justify-between gap-3 shrink-0">
          <p className="text-xs text-muted" aria-live="polite">
            {applied.length > 0 ? (
              <>
                Đã chọn <b className="text-foreground">{applied.length} mã</b>, giảm{" "}
                <b className="text-success-dark">{formatCurrency(totalDiscount)}</b>
              </>
            ) : (
              "Chưa chọn mã nào"
            )}
          </p>
          <Button type="button" onClick={onClose} className="rounded-xl px-6 text-xs font-semibold">
            Xong
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
