import apiClient from "./apiClient";

export type PaymentStatus = "CREATED" | "FAILED" | "RECEIVED" | "COMPLETED" | "REFUND_REQUIRED" | "REFUNDED";

export interface PaymentTransaction {
  id: string;
  order_id: string;
  branch_id: string;
  provider: string;
  txn_ref: string;
  amount: number | string;
  status: PaymentStatus;
  provider_transaction_no?: string | null;
  note?: string | null;
  received_at?: string | null;
  refunded_at?: string | null;
  refunded_by?: string | null;
  created_at: string;
}

/** Tiền của một đơn đã huỷ: đang chờ hoàn, đã hoàn, hoặc không có gì phải hoàn (null) */
export interface OrderRefund {
  status: "REFUND_REQUIRED" | "REFUNDED" | null;
  amount: number;
  refundedAt: string | null;
}

export const REFUND_REQUIRED_QUERY_KEY = ["payments", "refund-required"];

export const paymentApi = {
  /** Các giao dịch đang chờ hoàn tiền (BE giới hạn theo chi nhánh của quản lý) */
  getRefundRequired: async (): Promise<PaymentTransaction[]> => {
    const res = await apiClient.get<PaymentTransaction[]>("/payments/transactions", { params: { status: "REFUND_REQUIRED" } });
    return Array.isArray(res.data) ? res.data : [];
  },

  /** Khách xem tình trạng hoàn tiền đơn của mình */
  getMyRefund: async (orderId: string): Promise<OrderRefund> => {
    const res = await apiClient.get<OrderRefund>(`/payments/my/${orderId}/refund`);
    return res.data;
  },

  /** Sổ giao dịch của một đơn (khu quản trị, BE tự giới hạn theo chi nhánh) */
  getOrderTransactions: async (orderId: string): Promise<PaymentTransaction[]> => {
    const res = await apiClient.get<PaymentTransaction[]>("/payments/transactions", { params: { orderId } });
    return Array.isArray(res.data) ? res.data : [];
  },

  /** Quản lý ghi nhận đã chuyển tiền hoàn cho khách */
  confirmRefund: async (transactionId: string): Promise<void> => {
    await apiClient.post(`/payments/transactions/${transactionId}/refunded`);
  },
};
