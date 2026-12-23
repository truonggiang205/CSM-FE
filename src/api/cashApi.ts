import apiClient from "./apiClient";
import type { Paginated } from "./orderApi";

/** Tiền của một chi nhánh: phần đã về công ty và phần COD còn giữ tại chi nhánh */
export interface BranchCashSummary {
  branchId: string;
  onlineAmount: number;
  onlineOrders: number;
  holdingAmount: number;
  holdingOrders: number;
  remittedAmount: number;
  remittedOrders: number;
  oldestHoldingAt: string | null;
}

export interface HoldingOrder {
  id: string;
  amount: number;
  collectedAt: string;
}

/** Phiếu nộp tiền: công ty đã nhận tiền COD của chi nhánh */
export interface CashRemittance {
  id: string;
  branch_id: string;
  amount: number;
  order_count: number;
  note?: string | null;
  received_by: string;
  created_at: string;
}

export const cashApi = {
  getSummary: async (): Promise<BranchCashSummary[]> => {
    const res = await apiClient.get<BranchCashSummary[]>("/orders/cash/summary");
    return Array.isArray(res.data) ? res.data : [];
  },

  /** `total` có thể lớn hơn số đơn trả về: BE chỉ gửi tối đa 500 đơn cũ nhất */
  getHoldingOrders: async (branchId: string): Promise<{ total: number; items: HoldingOrder[] }> => {
    const res = await apiClient.get<{ total: number; items: HoldingOrder[] }>("/orders/cash/holding", {
      params: { branchId },
    });
    return res.data;
  },

  getRemittances: async (params: { branchId?: string; page: number; limit: number }): Promise<Paginated<CashRemittance>> => {
    const res = await apiClient.get<Paginated<CashRemittance>>("/orders/cash/remittances", { params });
    return res.data;
  },

  createRemittance: async (payload: { branchId: string; orderIds: string[]; note?: string }): Promise<CashRemittance> => {
    const res = await apiClient.post<CashRemittance>("/orders/cash/remittances", payload);
    return res.data;
  },
};
