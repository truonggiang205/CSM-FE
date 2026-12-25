import { useState } from "react";
import { RefreshCw, Undo2, X } from "lucide-react";
import { orderApi, type DeliveryFailureReason, type Order } from "../../../api/orderApi";
import { Button } from "../../../components/ui/Button";
import { findChangedOrder, orderErrorText } from "../utils/orderSync";

const REASONS: { value: DeliveryFailureReason; label: string }[] = [
  { value: "UNREACHABLE", label: "Không liên lạc được với khách" },
  { value: "REFUSED", label: "Khách từ chối nhận hàng" },
  { value: "WRONG_ADDRESS", label: "Địa chỉ sai hoặc không tìm thấy" },
  { value: "RESCHEDULED", label: "Khách hẹn giao lại sau" },
  { value: "OTHER", label: "Lý do khác" },
];
const MAX_NOTE = 200;

interface DeliveryFailureDialogProps {
  order: Pick<Order, "id" | "status">;
  onClose: () => void;
  onDone: (updated: Order) => void | Promise<void>;
  /** Đơn đã bị người khác đổi trạng thái: trang cha đóng hộp thoại và cập nhật theo đơn mới nhất */
  onStale: (latest: Order) => void;
}

/** Báo giao không thành công: đơn quay về chờ giao để giao lại hoặc huỷ. */
export function DeliveryFailureDialog({ order, onClose, onDone, onStale }: DeliveryFailureDialogProps) {
  const [reason, setReason] = useState<DeliveryFailureReason | null>(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const missingNote = reason === "OTHER" && !note.trim();

  const submit = async () => {
    if (!reason) return;
    setSubmitting(true);
    setError("");
    try {
      await onDone(await orderApi.reportDeliveryFailure(order.id, reason, note.trim()));
    } catch (err) {
      const latest = await findChangedOrder(order);
      if (latest) onStale(latest);
      else setError(orderErrorText(err, "Không thể cập nhật đơn hàng."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 !mt-0 z-[130] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="failure-dialog-title"
    >
      <div className="bg-surface rounded-2xl border border-border shadow-2xl p-5 max-w-md w-full max-h-full overflow-y-auto space-y-4">
        <div className="flex items-start justify-between gap-3">
          <h3 id="failure-dialog-title" className="font-semibold text-base text-foreground flex items-center gap-2">
            <Undo2 className="w-5 h-5 text-warning-dark shrink-0" />
            Giao không thành công đơn #{order.id.slice(0, 8)}
          </h3>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="p-1 rounded-lg text-muted hover:text-foreground hover:bg-surface-soft"
            aria-label="Đóng"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-sm text-muted">
          Mang hàng về cửa hàng. Đơn quay lại bước chờ giao để giao lại hoặc hủy, khách nhận được thông báo kèm lý do.
        </p>

        <fieldset className="space-y-1.5" disabled={submitting}>
          <legend className="text-xs font-semibold text-foreground mb-1.5">Lý do</legend>
          {REASONS.map((r) => (
            <label
              key={r.value}
              className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl border text-sm cursor-pointer transition-colors ${
                reason === r.value ? "border-primary bg-primary-tint/40 text-foreground" : "border-border hover:bg-surface-soft"
              }`}
            >
              <input
                type="radio"
                name="failure-reason"
                value={r.value}
                checked={reason === r.value}
                onChange={() => setReason(r.value)}
                className="accent-primary"
              />
              {r.label}
            </label>
          ))}
        </fieldset>

        <div className="space-y-1.5">
          <label htmlFor="failure-note" className="text-xs font-semibold text-foreground">
            Ghi chú {reason === "OTHER" ? "(bắt buộc)" : "(không bắt buộc)"}
          </label>
          <textarea
            id="failure-note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={MAX_NOTE}
            rows={2}
            disabled={submitting}
            className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
          />
          <p className="text-xs text-muted">Chỉ cửa hàng xem được ghi chú này.</p>
        </div>

        {error && (
          <p role="alert" className="text-xs text-danger-dark bg-danger-pastel border border-danger/30 rounded-lg px-3 py-2">
            {error}
          </p>
        )}

        <div className="flex items-center justify-end gap-2">
          <Button variant="outline" size="sm" onClick={onClose} disabled={submitting} className="rounded-xl text-xs font-semibold">
            Quay lại
          </Button>
          <Button
            size="sm"
            onClick={submit}
            disabled={submitting || !reason || missingNote}
            className="rounded-xl text-xs font-semibold gap-1.5"
          >
            {submitting && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
            Xác nhận
          </Button>
        </div>
      </div>
    </div>
  );
}
