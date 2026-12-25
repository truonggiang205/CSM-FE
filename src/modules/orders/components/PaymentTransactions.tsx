import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { paymentApi, PaymentStatus, REFUND_REQUIRED_QUERY_KEY } from "../../../api/paymentApi";
import { Button } from "../../../components/ui/Button";
import { toast } from "../../../store/useToastStore";

const STATUS_TEXT: Record<PaymentStatus, { label: string; className: string }> = {
  CREATED: { label: "Chờ khách trả tiền", className: "bg-surface-soft text-muted" },
  FAILED: { label: "Không thành công", className: "bg-surface-soft text-muted" },
  RECEIVED: { label: "Đã nhận tiền, đang cập nhật đơn", className: "bg-pastel-sky text-info-dark" },
  COMPLETED: { label: "Đã nhận tiền", className: "bg-success-pastel text-success-dark" },
  REFUND_REQUIRED: { label: "Cần hoàn tiền", className: "bg-danger-pastel text-danger-dark" },
  REFUNDED: { label: "Đã hoàn tiền", className: "bg-success-pastel text-success-dark" },
};

const PROVIDER_LABEL: Record<string, string> = { VNPAY: "VNPay", MOMO: "MoMo" };

const formatCurrency = (v: number | string) =>
  new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" }).format(Number(v) || 0);

interface PaymentTransactionsProps {
  orderId: string;
  /** Đổi giá trị này để tải lại sau khi đơn đổi trạng thái */
  orderStatus: string;
  canRefund: boolean;
}

/** Các giao dịch trả tiền online của đơn; quản lý xác nhận đã hoàn tiền tại đây */
export function PaymentTransactions({ orderId, orderStatus, canRefund }: PaymentTransactionsProps) {
  const queryClient = useQueryClient();
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const { data = [], isLoading, isError } = useQuery({
    queryKey: ["order-payments", orderId, orderStatus],
    queryFn: () => paymentApi.getOrderTransactions(orderId),
  });

  const handleRefunded = async (id: string) => {
    setSaving(true);
    try {
      await paymentApi.confirmRefund(id);
      toast.success("Đã ghi nhận hoàn tiền cho khách");
      setConfirmingId(null);
      queryClient.invalidateQueries({ queryKey: REFUND_REQUIRED_QUERY_KEY });
      await queryClient.invalidateQueries({ queryKey: ["order-payments", orderId] });
    } catch (err: unknown) {
      const e = err as { response?: { data?: { message?: string } } };
      toast.error(e.response?.data?.message || "Chưa ghi nhận được hoàn tiền, vui lòng thử lại");
    } finally {
      setSaving(false);
    }
  };

  if (isLoading) return <p className="text-xs text-muted">Đang tải giao dịch...</p>;
  if (isError) return <p className="text-xs text-danger-dark">Không tải được sổ giao dịch.</p>;
  if (data.length === 0) return <p className="text-xs text-muted">Chưa có giao dịch online nào.</p>;

  return (
    <ul className="space-y-3" data-testid="payment-transactions">
      {data.map((t) => {
        const status = STATUS_TEXT[t.status] || { label: t.status, className: "bg-surface-soft text-muted" };
        return (
          <li key={t.id} className="text-xs space-y-1.5 pb-3 border-b border-border/60 last:border-0 last:pb-0">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-foreground">
                {PROVIDER_LABEL[t.provider] || "Mô phỏng"} · {formatCurrency(t.amount)}
              </span>
              <span className={`px-2 py-0.5 rounded-md font-semibold shrink-0 ${status.className}`}>{status.label}</span>
            </div>
            <p className="text-muted font-mono break-all">
              {t.provider_transaction_no ? `Mã GD cổng: ${t.provider_transaction_no}` : `Mã: ${t.txn_ref}`}
            </p>
            {t.note && <p className="text-muted">{t.note}</p>}
            {t.status === "REFUNDED" && t.refunded_at && (
              <p className="text-muted">
                Hoàn lúc {new Date(t.refunded_at).toLocaleString("vi-VN")}
                {t.refunded_by ? ` bởi ${t.refunded_by}` : ""}
              </p>
            )}
            {t.status === "REFUND_REQUIRED" &&
              canRefund &&
              (confirmingId === t.id ? (
                <div className="space-y-2 p-2.5 rounded-xl bg-surface-soft border border-border">
                  <p className="text-foreground">Bạn đã chuyển lại {formatCurrency(t.amount)} cho khách?</p>
                  <div className="flex gap-2">
                    <Button size="sm" disabled={saving} onClick={() => handleRefunded(t.id)} className="rounded-xl text-xs">
                      Đã chuyển
                    </Button>
                    <Button size="sm" variant="outline" disabled={saving} onClick={() => setConfirmingId(null)} className="rounded-xl text-xs">
                      Chưa
                    </Button>
                  </div>
                </div>
              ) : (
                <Button size="sm" variant="outline" onClick={() => setConfirmingId(t.id)} className="rounded-xl text-xs">
                  Xác nhận đã hoàn tiền
                </Button>
              ))}
          </li>
        );
      })}
    </ul>
  );
}
