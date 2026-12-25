import React from "react";
import { Order, OrderStatus } from "../../../api/orderApi";
import { isPaidOrder } from "../utils/orderActions";

interface OrderStatusBadgeProps {
  status: OrderStatus;
  className?: string;
  onClick?: () => void;
}

export function OrderStatusBadge({ status, className = "", onClick }: OrderStatusBadgeProps) {
  const clickableClass = onClick ? "cursor-pointer hover:opacity-85 transition-opacity" : "";

  switch (status) {
    case "PENDING":
      return (
        <span
          onClick={onClick}
          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-warning-pastel text-warning-dark border border-warning/30 shadow-xs ${clickableClass} ${className}`}
        >
          <span className="w-1.5 h-1.5 rounded-full bg-warning-dark animate-pulse" />
          Chờ thanh toán
        </span>
      );
    case "CONFIRMED":
      return (
        <span
          onClick={onClick}
          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-info-pastel text-info-dark border border-info/30 shadow-xs ${clickableClass} ${className}`}
        >
          <span className="w-1.5 h-1.5 rounded-full bg-info-dark" />
          Đã xác nhận
        </span>
      );
    case "PAID":
      return (
        <span
          onClick={onClick}
          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-primary-tint text-primary-dark border border-primary/30 shadow-xs ${clickableClass} ${className}`}
        >
          <span className="w-1.5 h-1.5 rounded-full bg-primary" />
          Đã thanh toán
        </span>
      );
    case "DELIVERING":
      return (
        <span
          onClick={onClick}
          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-indigo-50 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 shadow-xs ${clickableClass} ${className}`}
        >
          <span className="w-1.5 h-1.5 rounded-full bg-indigo-600 animate-pulse" />
          Đang giao
        </span>
      );
    case "SHIPPED":
      return (
        <span
          onClick={onClick}
          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-success-pastel text-success-dark border border-success/30 shadow-xs ${clickableClass} ${className}`}
        >
          <span className="w-1.5 h-1.5 rounded-full bg-success" />
          Đã giao
        </span>
      );
    case "CANCELLED":
      return (
        <span
          onClick={onClick}
          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-danger-pastel text-danger-dark border border-danger/30 shadow-xs ${clickableClass} ${className}`}
        >
          <span className="w-1.5 h-1.5 rounded-full bg-danger-dark" />
          Đã hủy
        </span>
      );
    default:
      return (
        <span
          onClick={onClick}
          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-surface-soft text-muted border border-border ${clickableClass} ${className}`}
        >
          {status}
        </span>
      );
  }
}

/** Đơn đã giao hụt và chưa giao xong: nhắc nhân viên đây là lần giao lại */
export function DeliveryFailedNote({ order }: { order: Pick<Order, "status" | "delivery_failed_count"> }) {
  if (!order.delivery_failed_count || order.status === "SHIPPED" || order.status === "CANCELLED") return null;
  return <p className="mt-1 text-[11px] font-semibold text-warning-dark">Giao hụt {order.delivery_failed_count} lần</p>;
}

export function PaymentStatusBadge({
  order,
  className = "",
  onClick,
}: {
  order: Pick<Order, "status" | "payment_method" | "paid_at">;
  className?: string;
  onClick?: () => void;
}) {
  const isPaid = isPaidOrder(order);
  const isCancelled = order.status === "CANCELLED";
  const clickableClass = onClick ? "cursor-pointer hover:shadow-xs hover:scale-105 active:scale-95 transition-all" : "";

  if (isCancelled) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-danger-pastel text-danger-dark border border-danger/30 shadow-xs ${clickableClass} ${className}`}
      >
        <span className="w-1.5 h-1.5 rounded-full bg-danger-dark" />
        Đã hủy
      </button>
    );
  }

  if (isPaid) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-primary-tint text-primary-dark border border-primary/30 shadow-xs ${clickableClass} ${className}`}
      >
        <span className="w-1.5 h-1.5 rounded-full bg-primary" />
        Đã thanh toán
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-warning-pastel text-warning-dark border border-warning/30 shadow-xs ${clickableClass} ${className}`}
    >
      <span className="w-1.5 h-1.5 rounded-full bg-warning-dark animate-pulse" />
      Chưa thanh toán
    </button>
  );
}

export function DeliveryStatusBadge({
  status,
  className = "",
  onClick,
}: {
  status: OrderStatus;
  className?: string;
  onClick?: () => void;
}) {
  const clickableClass = onClick ? "cursor-pointer hover:shadow-xs hover:scale-105 active:scale-95 transition-all" : "";

  switch (status) {
    case "SHIPPED":
      return (
        <button
          type="button"
          onClick={onClick}
          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-success-pastel text-success-dark border border-success/30 shadow-xs ${clickableClass} ${className}`}
        >
          <span className="w-1.5 h-1.5 rounded-full bg-success" />
          Đã giao hàng
        </button>
      );
    case "DELIVERING":
      return (
        <button
          type="button"
          onClick={onClick}
          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-info-pastel text-info-dark border border-info/30 shadow-xs ${clickableClass} ${className}`}
        >
          <span className="w-1.5 h-1.5 rounded-full bg-info-dark animate-pulse" />
          Đang giao
        </button>
      );
    case "PAID":
      return (
        <button
          type="button"
          onClick={onClick}
          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-info-pastel text-info-dark border border-info/30 shadow-xs ${clickableClass} ${className}`}
        >
          <span className="w-1.5 h-1.5 rounded-full bg-info-dark animate-pulse" />
          Chờ giao hàng
        </button>
      );
    case "CONFIRMED":
      return (
        <button
          type="button"
          onClick={onClick}
          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-indigo-50 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 shadow-xs ${clickableClass} ${className}`}
        >
          <span className="w-1.5 h-1.5 rounded-full bg-indigo-600" />
          Chờ lấy hàng
        </button>
      );
    case "CANCELLED":
      return (
        <button
          type="button"
          onClick={onClick}
          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-danger-pastel text-danger-dark border border-danger/30 shadow-xs ${clickableClass} ${className}`}
        >
          <span className="w-1.5 h-1.5 rounded-full bg-danger-dark" />
          Đã hủy
        </button>
      );
    case "PENDING":
    default:
      return (
        <button
          type="button"
          onClick={onClick}
          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-surface-soft text-muted border border-border shadow-xs ${clickableClass} ${className}`}
        >
          <span className="w-1.5 h-1.5 rounded-full bg-muted" />
          Chờ thanh toán
        </button>
      );
  }
}

export default OrderStatusBadge;
