import { useEffect, useMemo, useRef, useState } from "react";
import { Camera, ImagePlus, PackageCheck, RefreshCw, Truck, X } from "lucide-react";
import { orderApi, Order, ProofStage } from "../../../api/orderApi";
import { Button } from "../../../components/ui/Button";
import { compressImage } from "../../../lib/compressImage";
import { resolveAssetUrl } from "../../../lib/assetUrl";
import { needsCodCollection } from "../utils/orderActions";
import { findChangedOrder, orderErrorText } from "../utils/orderSync";

const MAX_FILES = 3;
const MAX_SIZE = 2 * 1024 * 1024;
const ACCEPT = "image/jpeg,image/png,image/webp";

interface DeliveryProofDialogProps {
  order: Pick<Order, "id" | "status" | "payment_method" | "paid_at" | "total_amount">;
  /** DELIVERING: chụp hàng đã đóng gói đủ rồi bắt đầu giao. SHIPPED: chụp lúc giao xong rồi xác nhận đã giao. */
  target: "DELIVERING" | "SHIPPED";
  onClose: () => void;
  onDone: (updated: Order) => void | Promise<void>;
  /** Đơn đã bị người khác đổi trạng thái: trang cha đóng hộp thoại và cập nhật theo đơn mới nhất */
  onStale: (latest: Order) => void;
}

/**
 * Hộp thoại bắt buộc ảnh minh chứng trước khi chuyển trạng thái giao hàng.
 * Tải ảnh lên trước (POST /orders/:id/proof), thành công rồi mới đổi trạng thái.
 */
export function DeliveryProofDialog({ order, target, onClose, onDone, onStale }: DeliveryProofDialogProps) {
  const stage: ProofStage = target === "DELIVERING" ? "PACKING" : "DELIVERY";
  const [files, setFiles] = useState<File[]>([]);
  // Ảnh của bước này đã nằm trên máy chủ (lần trước tải xong nhưng chưa đổi được trạng thái), không bắt chụp lại
  const [savedUrls, setSavedUrls] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);

  // Màn hình có thể đang giữ dữ liệu cũ: lấy đơn mới nhất khi mở hộp thoại
  const onStaleRef = useRef(onStale);
  useEffect(() => {
    onStaleRef.current = onStale;
  }, [onStale]);
  useEffect(() => {
    let active = true;
    orderApi
      .getOrderById(order.id)
      .then((latest) => {
        if (!active) return;
        if (latest.status !== order.status) onStaleRef.current(latest);
        else setSavedUrls((stage === "PACKING" ? latest.packing_proof_urls : latest.delivery_proof_urls) ?? []);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [order.id, order.status, stage]);

  const previews = useMemo(() => files.map((f) => URL.createObjectURL(f)), [files]);
  useEffect(() => () => previews.forEach((u) => URL.revokeObjectURL(u)), [previews]);

  const code = `#${order.id.slice(0, 8)}`;
  const copy =
    stage === "PACKING"
      ? {
          title: `Bắt đầu giao đơn ${code}`,
          hint: "Chụp ảnh hàng đã đóng gói đủ món (thấy rõ các món và mã đơn nếu có).",
          confirm: "Tải ảnh & bắt đầu giao",
          icon: Truck,
        }
      : {
          title: `Xác nhận đã giao đơn ${code}`,
          hint: "Chụp ảnh lúc giao hàng xong (hàng trong tay khách hoặc tại địa chỉ nhận).",
          confirm: needsCodCollection(order) ? "Đã giao, đã thu tiền" : "Tải ảnh & xác nhận đã giao",
          icon: PackageCheck,
        };
  const Icon = copy.icon;
  // Đơn COD: xác nhận đã giao cũng là xác nhận đã thu đủ tiền
  const codAmount =
    target === "SHIPPED" && needsCodCollection(order) ? `${(Number(order.total_amount) || 0).toLocaleString("vi-VN")}đ` : "";

  const addFiles = async (picked: File[]) => {
    if (picked.length === 0) return;
    setError("");
    const bad = picked.find((f) => !ACCEPT.split(",").includes(f.type));
    if (bad) {
      setError("Chỉ chấp nhận ảnh JPG, PNG hoặc WEBP.");
      return;
    }
    // Ảnh chụp bằng điện thoại thường 3-8MB, thu nhỏ trước khi kiểm tra dung lượng
    setPreparing(true);
    const ready = await Promise.all(picked.map(compressImage));
    setPreparing(false);
    const tooBig = ready.find((f) => f.size > MAX_SIZE);
    if (tooBig) {
      setError(`Ảnh "${tooBig.name}" vượt quá 2MB.`);
      return;
    }
    if (files.length + ready.length > MAX_FILES) {
      setError(`Tối đa ${MAX_FILES} ảnh.`);
    }
    setFiles((prev) => [...prev, ...ready].slice(0, MAX_FILES));
  };

  const submit = async () => {
    if (files.length === 0 && savedUrls.length === 0) {
      setError("Vui lòng chọn ít nhất 1 ảnh minh chứng.");
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      if (files.length > 0) {
        const uploaded = await orderApi.uploadDeliveryProof(order.id, stage, files);
        // Bước đổi trạng thái bên dưới có lỗi thì lần bấm sau dùng lại ảnh này
        setSavedUrls((stage === "PACKING" ? uploaded.packing_proof_urls : uploaded.delivery_proof_urls) ?? []);
        setFiles([]);
      }
      const updated = await orderApi.updateOrderStatus(order.id, target);
      await onDone(updated);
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
      className="fixed inset-0 z-[130] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="proof-dialog-title"
    >
      <div className="bg-surface rounded-2xl border border-border shadow-2xl p-5 max-w-md w-full space-y-4">
        <div className="flex items-start justify-between gap-3">
          <h3 id="proof-dialog-title" className="font-semibold text-base text-foreground flex items-center gap-2">
            <Icon className="w-5 h-5 text-primary" />
            {copy.title}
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

        <p className="text-sm text-muted">{copy.hint} Bắt buộc 1–3 ảnh, ảnh lớn được tự thu nhỏ.</p>

        {codAmount && (
          <p className="text-sm text-warning-dark bg-warning-pastel border border-warning/30 rounded-xl px-3 py-2">
            Đơn COD: thu đủ <b>{codAmount}</b> của khách rồi mới xác nhận.
          </p>
        )}

        <div className="grid grid-cols-3 gap-2">
          {files.length === 0 &&
            savedUrls.map((url, idx) => (
              <div key={url} className="relative aspect-square rounded-xl overflow-hidden border border-success/40 bg-surface-soft">
                <img src={resolveAssetUrl(url)} alt={`Ảnh đã tải lên ${idx + 1}`} className="w-full h-full object-cover" />
                <span className="absolute inset-x-0 bottom-0 bg-black/60 text-white text-[11px] text-center py-0.5">Đã tải lên</span>
              </div>
            ))}
          {previews.map((src, idx) => (
            <div key={src} className="relative aspect-square rounded-xl overflow-hidden border border-border bg-surface-soft">
              <img src={src} alt={`Ảnh minh chứng ${idx + 1}`} className="w-full h-full object-cover" />
              <button
                type="button"
                onClick={() => setFiles((prev) => prev.filter((_, i) => i !== idx))}
                disabled={submitting}
                className="absolute top-1 right-1 p-1 rounded-full bg-black/60 text-white hover:bg-black/80"
                aria-label={`Bỏ ảnh ${idx + 1}`}
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          ))}
          {files.length < MAX_FILES && (
            <button
              type="button"
              onClick={() => cameraRef.current?.click()}
              disabled={submitting || preparing}
              className="hidden [@media(pointer:coarse)]:flex aspect-square rounded-xl border-2 border-dashed border-border text-muted flex-col items-center justify-center gap-1 text-xs font-semibold"
            >
              <Camera className="w-5 h-5" />
              Chụp ảnh
            </button>
          )}
          {files.length < MAX_FILES && (
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              disabled={submitting || preparing}
              className="aspect-square rounded-xl border-2 border-dashed border-border hover:border-primary hover:bg-primary-tint/40 text-muted hover:text-primary-dark flex flex-col items-center justify-center gap-1 text-xs font-semibold transition-colors"
            >
              {preparing ? (
                <RefreshCw className="w-5 h-5 animate-spin" />
              ) : (
                <ImagePlus className="w-5 h-5" />
              )}
              {preparing ? "Đang xử lý ảnh" : files.length > 0 ? "Thêm ảnh" : savedUrls.length > 0 ? "Chọn ảnh khác" : "Chọn ảnh"}
            </button>
          )}
        </div>
        <input
          ref={inputRef}
          type="file"
          accept={ACCEPT}
          multiple
          className="hidden"
          data-testid="proof-file-input"
          onChange={(e) => {
            addFiles(Array.from(e.target.files || []));
            e.target.value = "";
          }}
        />

        {/* Trên điện thoại, capture mở thẳng camera nên tách riêng khỏi ô chọn ảnh có sẵn */}
        <input
          ref={cameraRef}
          type="file"
          accept={ACCEPT}
          capture="environment"
          className="hidden"
          data-testid="proof-camera-input"
          onChange={(e) => {
            addFiles(Array.from(e.target.files || []));
            e.target.value = "";
          }}
        />

        {error && <p className="text-xs text-danger-dark bg-danger-pastel border border-danger/30 rounded-lg px-3 py-2">{error}</p>}

        <div className="pt-1 flex items-center justify-end gap-2">
          <Button variant="outline" size="sm" onClick={onClose} disabled={submitting} className="rounded-xl text-xs font-semibold">
            Quay lại
          </Button>
          <Button
            size="sm"
            onClick={submit}
            disabled={submitting || preparing || (files.length === 0 && savedUrls.length === 0)}
            className="rounded-xl text-xs font-semibold gap-1.5"
          >
            {submitting ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Icon className="w-3.5 h-3.5" />}
            {copy.confirm}
          </Button>
        </div>
      </div>
    </div>
  );
}

/** Lưới ảnh minh chứng (đóng gói / giao hàng) để khách và quản lý xem, bấm để mở ảnh lớn. */
export function DeliveryProofGallery({
  order,
  resolveUrl,
  compact = false,
}: {
  order: Pick<Order, "packing_proof_urls" | "delivery_proof_urls">;
  resolveUrl: (url: string) => string;
  compact?: boolean;
}) {
  const groups = [
    { key: "packing", label: "Đóng gói đủ hàng", urls: order.packing_proof_urls ?? [] },
    { key: "delivery", label: "Lúc giao xong", urls: order.delivery_proof_urls ?? [] },
  ].filter((g) => g.urls.length > 0);
  if (groups.length === 0) return null;

  return (
    <div className="space-y-3">
      <p className={`font-bold text-foreground flex items-center gap-1.5 ${compact ? "text-xs uppercase tracking-wider text-muted" : "text-sm"}`}>
        <Camera className="w-4 h-4 text-primary" />
        Ảnh minh chứng từ shop
      </p>
      <div className={`grid gap-3 ${groups.length > 1 && !compact ? "sm:grid-cols-2" : ""}`}>
        {groups.map((g) => (
          <div key={g.key} className="space-y-1.5">
            <span className="text-xs text-muted font-semibold">{g.label}</span>
            <div className="flex gap-2 flex-wrap">
              {g.urls.map((u, i) => (
                <a
                  key={u}
                  href={resolveUrl(u)}
                  target="_blank"
                  rel="noreferrer"
                  className="block w-20 h-20 rounded-xl overflow-hidden border border-border hover:ring-2 hover:ring-primary/40 transition"
                >
                  <img src={resolveUrl(u)} alt={`${g.label} ${i + 1}`} className="w-full h-full object-cover" loading="lazy" />
                </a>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default DeliveryProofDialog;
