import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { X } from "lucide-react";
import { cashApi } from "../../../api/cashApi";
import { Button } from "../../../components/ui/Button";
import { ErrorState } from "../../../components/ui/ErrorState";
import { Input } from "../../../components/ui/Input";
import { Skeleton } from "../../../components/ui/Skeleton";
import { formatDateTimeVN } from "../../../lib/datetime";
import { toast } from "../../../store/useToastStore";

const formatMoney = (value: number) => `${value.toLocaleString("vi-VN")}đ`;

interface HoldingOrdersDialogProps {
  branchId: string;
  branchName: string;
  /** Admin tick đơn và xác nhận đã nhận tiền; quản lý chi nhánh chỉ xem danh sách */
  canConfirm: boolean;
  onClose: () => void;
}

/** Các đơn COD chi nhánh đã thu tiền nhưng chưa nộp về công ty. */
export function HoldingOrdersDialog({ branchId, branchName, canConfirm, onClose }: HoldingOrdersDialogProps) {
  const queryClient = useQueryClient();
  // Mặc định chọn hết; chỉ lưu những đơn admin bỏ tick
  const [excluded, setExcluded] = useState<ReadonlySet<string>>(new Set());
  const [note, setNote] = useState("");

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["cash", "holding", branchId],
    queryFn: () => cashApi.getHoldingOrders(branchId),
    staleTime: 0,
  });
  const orders = data?.items ?? [];
  const selected = orders.filter((o) => !excluded.has(o.id));
  const selectedAmount = selected.reduce((sum, o) => sum + o.amount, 0);

  const confirm = useMutation({
    mutationFn: () =>
      cashApi.createRemittance({ branchId, orderIds: selected.map((o) => o.id), note: note.trim() || undefined }),
    onSuccess: (receipt) => {
      toast.success(`Đã ghi nhận ${formatMoney(Number(receipt.amount))} từ ${branchName}`);
      queryClient.invalidateQueries({ queryKey: ["cash"] });
      onClose();
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || "Chưa ghi nhận được tiền. Vui lòng thử lại.");
      refetch();
    },
  });
  const isSaving = confirm.isPending;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isSaving) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, isSaving]);

  const toggle = (id: string) =>
    setExcluded((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="holding-orders-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !isSaving) onClose();
      }}
    >
      <div className="w-full max-w-lg max-h-[85dvh] flex flex-col rounded-2xl bg-surface border border-border shadow-modal overflow-hidden">
        <div className="flex items-start justify-between gap-3 p-5 border-b border-border">
          <div className="min-w-0">
            <h2 id="holding-orders-title" className="text-base font-bold text-foreground">
              {canConfirm ? "Nhận tiền COD" : "Tiền COD chưa nộp về công ty"}
            </h2>
            <p className="text-sm text-muted mt-0.5 truncate">{branchName}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            aria-label="Đóng"
            className="p-1.5 rounded-lg text-muted hover:text-foreground hover:bg-surface-soft"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto">
          {isLoading ? (
            <div className="p-5 space-y-3">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-9 w-full" />
              ))}
            </div>
          ) : isError ? (
            <ErrorState message="Không tải được danh sách đơn." onRetry={() => refetch()} />
          ) : orders.length === 0 ? (
            <p className="p-8 text-center text-sm text-muted">Chi nhánh đã nộp hết tiền COD.</p>
          ) : (
            <>
              {canConfirm && (
                <label className="flex items-center gap-3 px-5 py-2.5 border-b border-border bg-surface-soft text-sm font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    className="w-4 h-4 accent-primary"
                    checked={selected.length === orders.length}
                    onChange={(e) => setExcluded(e.target.checked ? new Set() : new Set(orders.map((o) => o.id)))}
                  />
                  Chọn tất cả
                </label>
              )}
              <ul className="divide-y divide-border/60">
                {orders.map((o) => (
                  <li key={o.id}>
                    <label className={`flex items-center gap-3 px-5 py-2.5 text-sm ${canConfirm ? "cursor-pointer hover:bg-surface-soft/60" : ""}`}>
                      {canConfirm && (
                        <input
                          type="checkbox"
                          className="w-4 h-4 accent-primary"
                          checked={!excluded.has(o.id)}
                          onChange={() => toggle(o.id)}
                        />
                      )}
                      <span className="flex-1 min-w-0">
                        <span className="block font-mono text-foreground">#{o.id.slice(0, 8).toUpperCase()}</span>
                        <span className="block text-xs text-muted">Thu lúc {formatDateTimeVN(o.collectedAt)}</span>
                      </span>
                      <span className="font-semibold tabular-nums">{formatMoney(o.amount)}</span>
                    </label>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>

        {orders.length > 0 && (
          <div className="p-5 border-t border-border space-y-3">
            {data && data.total > orders.length && (
              <p className="text-xs text-warning-dark">
                Đang hiện {orders.length} đơn cũ nhất trong {data.total} đơn chưa nộp.
              </p>
            )}
            {canConfirm && (
              <Input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={500}
                aria-label="Ghi chú phiếu nộp tiền"
                placeholder="Ghi chú, ví dụ: chuyển khoản ngày 24/12 (không bắt buộc)"
                className="rounded-xl text-sm"
              />
            )}
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm text-muted">
                {selected.length} đơn
                <span className="block text-lg font-bold text-foreground tabular-nums">{formatMoney(selectedAmount)}</span>
              </p>
              {canConfirm && (
                <Button
                  onClick={() => confirm.mutate()}
                  disabled={selected.length === 0 || isSaving}
                  className="rounded-xl text-sm font-semibold"
                >
                  {isSaving ? "Đang ghi nhận..." : "Xác nhận đã nhận tiền"}
                </Button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
