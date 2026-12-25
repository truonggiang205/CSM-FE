import apiClient from "./apiClient";

/** Phạm vi áp dụng: toàn đơn, sản phẩm chọn riêng hoặc nhóm sản phẩm (danh mục) */
export type VoucherScope = "ALL" | "PRODUCT" | "CATEGORY";

export interface VoucherScopeTarget {
  id: string;
  name: string;
}

/** Món lẻ trong giỏ (không gồm combo) để tính voucher theo sản phẩm / nhóm sản phẩm */
export interface VoucherOrderItem {
  productId: string;
  categoryId?: string;
  amount: number;
}

export interface VoucherItem {
  id: string;
  code: string;
  description?: string;
  discount_type: "FIXED_AMOUNT" | "PERCENTAGE";
  discount_value: number;
  min_order_value: number;
  max_discount_amount?: number | null;
  usage_limit: number;
  max_usage_per_user?: number;
  is_freeship?: boolean;
  used_count: number;
  start_date: string;
  end_date: string;
  is_active: boolean;
  scope?: VoucherScope;
  scope_targets?: VoucherScopeTarget[] | null;
  /** HH:mm giờ Việt Nam; null = cả ngày. Giờ kết thúc nhỏ hơn giờ bắt đầu nghĩa là qua đêm. */
  daily_start_time?: string | null;
  daily_end_time?: string | null;
  created_at?: string;
}

/** ITEM: theo mặt hàng, ORDER: toàn đơn, FREESHIP: phí giao hàng */
export type VoucherKind = "ITEM" | "ORDER" | "FREESHIP";

export interface AppliedVoucher {
  code: string;
  kind: VoucherKind;
  discountAmount: number;
}

export interface ValidateVoucherCartResponse {
  applied: AppliedVoucher[];
  /** Mã không dùng được cho giỏ này kèm lý do; các mã còn lại vẫn được tính */
  rejected: { code: string; message: string }[];
  discountAmount: number;
}

export interface CreateVoucherPayload {
  code: string;
  description?: string | null;
  discount_type: "FIXED_AMOUNT" | "PERCENTAGE";
  discount_value: number;
  min_order_value?: number;
  max_discount_amount?: number | null;
  usage_limit?: number;
  max_usage_per_user?: number;
  is_freeship?: boolean;
  start_date: string;
  end_date: string;
  scope?: VoucherScope;
  scope_targets?: VoucherScopeTarget[] | null;
  /** HH:mm giờ Việt Nam; null = cả ngày. Giờ kết thúc nhỏ hơn giờ bắt đầu nghĩa là qua đêm. */
  daily_start_time?: string | null;
  daily_end_time?: string | null;
}

export const discountApi = {
  /** Tính các mã khách chọn cho cả giỏ hàng */
  validateVoucherCart: async (
    codes: string[],
    orderValue: number,
    shippingFee: number,
    items: VoucherOrderItem[],
  ): Promise<ValidateVoucherCartResponse> => {
    const res = await apiClient.post<ValidateVoucherCartResponse>("/vouchers/validate-cart", {
      codes,
      orderValue,
      shippingFee,
      // Nhóm sản phẩm do server tự tra, vì giỏ hàng lưu trên máy khách có thể đã cũ
      items: items.map(({ productId, amount }) => ({ productId, amount })),
    });
    return res.data;
  },

  // Lấy các voucher khả dụng cho khách hàng (hỗ trợ lọc theo userId)
  getAvailableVouchers: async (userId?: string): Promise<VoucherItem[]> => {
    const params: any = {};
    if (userId) params.userId = userId;
    const res = await apiClient.get<VoucherItem[]>("/vouchers", { params });
    return res.data;
  },

  // Dành cho Admin: Lấy toàn bộ voucher (kể cả đã hết hạn / tạm dừng)
  getAllVouchers: async (): Promise<VoucherItem[]> => {
    const res = await apiClient.get<VoucherItem[]>("/vouchers?all=true");
    return res.data;
  },

  // Dành cho Admin: Lấy lịch sử sử dụng của 1 voucher
  getVoucherUsages: async (voucherId: string) => {
    const res = await apiClient.get(`/vouchers/${voucherId}/usages`);
    return res.data;
  },

  // Hoàn lại lượt sử dụng voucher (khi huỷ đơn hoặc rollback)
  releaseVoucher: async (code: string, userId?: string, orderId?: string) => {
    const res = await apiClient.post("/vouchers/release", { code, userId, orderId });
    return res.data;
  },

  // Dành cho Admin: Tạo voucher mới
  createVoucher: async (payload: CreateVoucherPayload): Promise<VoucherItem> => {
    const res = await apiClient.post<VoucherItem>("/vouchers", payload);
    return res.data;
  },

  // Dành cho Admin: Sửa voucher (chỉ gửi các trường cần đổi)
  updateVoucher: async (id: string, payload: Partial<CreateVoucherPayload>): Promise<VoucherItem> => {
    const res = await apiClient.patch<VoucherItem>(`/vouchers/${id}`, payload);
    return res.data;
  },

  // Dành cho Admin: Xoá voucher (BE chặn khi mã đang gắn với đơn hàng)
  deleteVoucher: async (id: string): Promise<{ success: boolean; message: string }> => {
    const res = await apiClient.delete(`/vouchers/${id}`);
    return res.data;
  },

  // Dành cho Admin: Bật / Tắt trạng thái hoạt động của voucher
  toggleVoucher: async (id: string): Promise<VoucherItem> => {
    const res = await apiClient.patch<VoucherItem>(`/vouchers/${id}/toggle`);
    return res.data;
  },

  getSpinStatus: async (userId?: string): Promise<{ hasSpunToday: boolean; todayRecord: any }> => {
    try {
      const res = await apiClient.get<{ hasSpunToday: boolean; todayRecord: any }>(
        "/spin-wheel/status",
        { params: userId ? { userId } : undefined }
      );
      return res.data;
    } catch {
      return { hasSpunToday: false, todayRecord: null };
    }
  },

  spinWheel: async (userId?: string): Promise<{
    prizeIndex: number;
    prizeId: string;
    prizeLabel: string;
    voucherCode: string | null;
  }> => {
    const res = await apiClient.post("/spin-wheel/spin", { userId });
    return res.data;
  },
};
