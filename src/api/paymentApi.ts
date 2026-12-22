import apiClient from "./apiClient";

export type PaymentStatus = "CREATED" | "FAILED" | "RECEIVED" | "COMPLETED" | "REFUND_REQUIRED" | "REFUNDED";

export interface PaymentTransaction {
  id: string;
  order_id: string;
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

export const paymentApi = {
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
