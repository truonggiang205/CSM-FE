import apiClient from "./apiClient";
import type { AppliedVoucher } from "./discountApi";

export type OrderStatus = "PENDING" | "CONFIRMED" | "PAID" | "DELIVERING" | "SHIPPED" | "CANCELLED";
export type PaymentMethod = "COD" | "MOMO" | "ZALOPAY" | "ATM";

export interface OrderItemComboChild {
  productId: string;
  productName: string;
  quantity: number;
}

export interface OrderItem {
  id: string;
  product_id: string;
  product_name_snapshot: string;
  price_snapshot: number;
  quantity: number;
  item_type?: "PRODUCT" | "COMBO";
  combo_id?: string | null;
  combo_items_snapshot?: OrderItemComboChild[] | null;
}

export interface Order {
  id: string;
  user_id: string;
  branch_id: string;
  subtotal_amount?: number;
  discount_amount?: number;
  /** Các mã đã dùng, nối bằng ", " */
  voucher_code?: string;
  /** Số tiền giảm của từng mã (đơn cũ chỉ có voucher_code) */
  applied_vouchers?: AppliedVoucher[] | null;
  total_amount: number;
  payment_method: PaymentMethod;
  /** Thông tin giao hàng (đơn tạo trước 22/12/2026 không có) */
  recipient_name?: string | null;
  recipient_phone?: string | null;
  shipping_address?: string | null;
  note?: string | null;
  status: OrderStatus;
  created_at: string;
  updated_at: string;
  /** Mốc giờ từng bước (null nếu đơn chưa tới bước đó) */
  confirmed_at?: string | null;
  paid_at?: string | null;
  delivering_at?: string | null;
  shipped_at?: string | null;
  cancelled_at?: string | null;
  /** Ảnh minh chứng: đóng gói đủ hàng trước khi giao, và lúc giao xong (đường dẫn /uploads/proof-*) */
  packing_proof_urls?: string[];
  delivery_proof_urls?: string[];
  /** Số lần giao không thành công; đơn giao hụt quay về CONFIRMED (COD) hoặc PAID để giao lại */
  delivery_failed_count?: number;
  /** Lý do lần giao hụt gần nhất, null sau khi bắt đầu giao lại */
  delivery_failure_reason?: string | null;
  items: OrderItem[];
}

export type ProofStage = "PACKING" | "DELIVERY";

export type DeliveryFailureReason = "UNREACHABLE" | "REFUSED" | "WRONG_ADDRESS" | "RESCHEDULED" | "OTHER";

/** Một dòng lịch sử xử lý đơn (GET /orders/:id/activities), chỉ cửa hàng xem được */
export interface OrderActivity {
  id: string;
  action: "STATUS_CHANGED" | "PROOF_UPLOADED" | "DELIVERY_FAILED";
  from_status?: OrderStatus | null;
  to_status?: OrderStatus | null;
  /** SYSTEM = cổng thanh toán báo về hoặc job tự huỷ đơn quá hạn */
  actor_role: string;
  actor_name?: string | null;
  actor_email?: string | null;
  reason?: string | null;
  photo_urls?: string[] | null;
  created_at: string;
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface CreateOrderItemPayload {
  productId: string;
  quantity: number;
}

export interface CreateOrderComboPayload {
  comboId: string;
  quantity: number;
}

export interface CreateOrderPayload {
  branchId: string;
  items: CreateOrderItemPayload[];
  combos?: CreateOrderComboPayload[];
  shippingAddress: string;
  recipientName: string;
  recipientPhone: string;
  note?: string;
  paymentMethod: PaymentMethod;
  voucherCodes?: string[];
  /** Tổng tiền khách đang thấy; BE trả 409 PRICE_CHANGED nếu tổng thật đã khác */
  expectedTotal?: number;
}

export interface CreateOrderResponse {
  success: boolean;
  message: string;
  orderId: string;
  totalAmount: number;
  status: OrderStatus;
  paymentUrl?: string;
}

export interface QueryMyOrdersParams {
  page?: number;
  limit?: number;
  status?: OrderStatus;
  /** Nhiều trạng thái cách nhau dấu phẩy, vd. "CONFIRMED,PAID" */
  statuses?: string;
}

export interface QueryAllOrdersParams {
  page?: number;
  limit?: number;
  status?: OrderStatus | "ALL";
  /** Nhiều trạng thái cách nhau dấu phẩy, vd. "CONFIRMED,PAID" */
  statuses?: string;
  branchId?: string;
  search?: string;
  fromDate?: string;
  toDate?: string;
  /** UNPAID = đơn chưa thanh toán: PENDING (online) + CONFIRMED (COD chưa thu tiền). Khi có thì BE bỏ qua status */
  paymentState?: "UNPAID";
  paymentMethod?: PaymentMethod;
}

/** Số đơn theo trạng thái (GET /orders/stats), cùng phạm vi/bộ lọc với danh sách quản trị */
export type OrderStats = Record<OrderStatus | "ALL" | "UNPAID", number>;

/** Số liệu một ngày (GET /orders/stats/daily), date dạng YYYY-MM-DD theo giờ Việt Nam */
export interface DailyOrderStat {
  date: string;
  orders: number;
  paidOrders: number;
  revenue: number;
}

export interface CreatePaymentPayload {
  orderId: string;
  method: PaymentMethod;
  bankCode?: string;
}

export interface CreatePaymentResponse {
  success: boolean;
  paymentUrl?: string;
  message?: string;
}

export interface OrderReview {
  id: string;
  /** Danh sách công khai không có mã đơn và mã khách */
  order_id?: string;
  user_id?: string;
  customer_name: string;
  rating: number;
  comment: string;
  purchased_item?: string | null;
  admin_reply?: string | null;
  created_at: string;
}

export function mapBackendOrderItemToFrontend(raw: any): OrderItem {
  return {
    id: raw.id,
    product_id: raw.product_id || raw.productId,
    product_name_snapshot: raw.product_name_snapshot || raw.productName || "Sản phẩm",
    price_snapshot: Number(raw.price_snapshot || raw.price) || 0,
    quantity: Number(raw.quantity) || 1,
    item_type: raw.item_type || "PRODUCT",
    combo_id: raw.combo_id || null,
    combo_items_snapshot: Array.isArray(raw.combo_items_snapshot) ? raw.combo_items_snapshot : null,
  };
}

export function mapBackendOrderToFrontend(raw: any): Order {
  return {
    id: raw.id,
    user_id: raw.user_id || raw.userId,
    branch_id: raw.branch_id || raw.branchId,
    subtotal_amount: Number(raw.subtotal_amount ?? raw.subtotalAmount) || 0,
    discount_amount: Number(raw.discount_amount ?? raw.discountAmount) || 0,
    voucher_code: raw.voucher_code || raw.voucherCode || undefined,
    applied_vouchers: Array.isArray(raw.applied_vouchers) ? raw.applied_vouchers : null,
    total_amount: Number(raw.total_amount || raw.totalAmount) || 0,
    payment_method: (raw.payment_method || raw.paymentMethod || "COD") as PaymentMethod,
    recipient_name: raw.recipient_name ?? null,
    recipient_phone: raw.recipient_phone ?? null,
    shipping_address: raw.shipping_address ?? null,
    note: raw.note ?? null,
    status: raw.status as OrderStatus,
    created_at: raw.created_at || raw.createdAt || new Date().toISOString(),
    updated_at: raw.updated_at || raw.updatedAt || new Date().toISOString(),
    confirmed_at: raw.confirmed_at ?? raw.confirmedAt ?? null,
    paid_at: raw.paid_at ?? raw.paidAt ?? null,
    delivering_at: raw.delivering_at ?? raw.deliveringAt ?? null,
    shipped_at: raw.shipped_at ?? raw.shippedAt ?? null,
    cancelled_at: raw.cancelled_at ?? raw.cancelledAt ?? null,
    packing_proof_urls: Array.isArray(raw.packing_proof_urls) ? raw.packing_proof_urls : [],
    delivery_proof_urls: Array.isArray(raw.delivery_proof_urls) ? raw.delivery_proof_urls : [],
    delivery_failed_count: Number(raw.delivery_failed_count) || 0,
    delivery_failure_reason: raw.delivery_failure_reason ?? null,
    items: Array.isArray(raw.items) ? raw.items.map(mapBackendOrderItemToFrontend) : [],
  };
}

export function mapBackendOrdersPageToFrontend(raw: any): Paginated<Order> {
  const items = Array.isArray(raw.items) ? raw.items.map(mapBackendOrderToFrontend) : [];
  return {
    items,
    total: Number(raw.total) || items.length,
    page: Number(raw.page) || 1,
    limit: Number(raw.limit) || 10,
    totalPages: Number(raw.totalPages) || 1,
  };
}

export const orderApi = {
  /** `idempotencyKey` giữ nguyên khi thử lại cùng một lần đặt: BE trả về đơn đã tạo thay vì tạo đơn thứ hai */
  createOrder: async (payload: CreateOrderPayload, idempotencyKey: string): Promise<CreateOrderResponse> => {
    const res = await apiClient.post<CreateOrderResponse>("/orders", payload, {
      headers: { "Idempotency-Key": idempotencyKey },
      // Saga đặt hàng gọi nhiều service, chờ lâu hơn mặc định 10 giây
      timeout: 30000,
    });
    return res.data;
  },

  /** Nhân viên tải ảnh minh chứng: PACKING khi đơn đã thanh toán, DELIVERY khi đơn đang giao (1-3 ảnh, ≤ 2MB) */
  uploadDeliveryProof: async (orderId: string, stage: ProofStage, files: File[]): Promise<Order> => {
    const formData = new FormData();
    formData.append("stage", stage);
    files.forEach((f) => formData.append("images", f));
    const res = await apiClient.post<any>(`/orders/${orderId}/proof`, formData, {
      headers: { "Content-Type": "multipart/form-data" },
    });
    return mapBackendOrderToFrontend(res.data);
  },

  getMyOrders: async (params?: QueryMyOrdersParams): Promise<Paginated<Order>> => {
    const res = await apiClient.get<any>("/orders/my", { params });
    return mapBackendOrdersPageToFrontend(res.data);
  },

  /** Chi tiết đơn cho trang "Đơn hàng của tôi": BE chỉ trả về khi người đang đăng nhập là chủ đơn (khác thì 404) */
  getMyOrderById: async (id: string): Promise<Order> => {
    const res = await apiClient.get<any>(`/orders/my/${id}`);
    return mapBackendOrderToFrontend(res.data);
  },

  /** Chi tiết đơn cho khu quản trị (ADMIN xem mọi đơn, quản lý / nhân viên theo chi nhánh) */
  getOrderById: async (id: string): Promise<Order> => {
    const res = await apiClient.get<any>(`/orders/${id}`);
    return mapBackendOrderToFrontend(res.data);
  },

  getAllOrders: async (params?: QueryAllOrdersParams): Promise<Paginated<Order>> => {
    const res = await apiClient.get<any>("/orders", { params });
    return mapBackendOrdersPageToFrontend(res.data);
  },

  getOrderStats: async (
    params?: Omit<QueryAllOrdersParams, "page" | "limit" | "status" | "paymentState">,
  ): Promise<OrderStats> => {
    const res = await apiClient.get<Partial<OrderStats>>("/orders/stats", { params });
    const d = res.data || {};
    return {
      ALL: Number(d.ALL) || 0,
      UNPAID: Number(d.UNPAID) || 0,
      PENDING: Number(d.PENDING) || 0,
      CONFIRMED: Number(d.CONFIRMED) || 0,
      PAID: Number(d.PAID) || 0,
      DELIVERING: Number(d.DELIVERING) || 0,
      SHIPPED: Number(d.SHIPPED) || 0,
      CANCELLED: Number(d.CANCELLED) || 0,
    };
  },

  getDailyStats: async (params: { fromDate: string; branchId?: string }): Promise<DailyOrderStat[]> => {
    const res = await apiClient.get<DailyOrderStat[]>("/orders/stats/daily", { params });
    return Array.isArray(res.data) ? res.data : [];
  },

  updateOrderStatus: async (id: string, status: OrderStatus): Promise<Order> => {
    const res = await apiClient.patch<any>(`/orders/${id}/status`, { status });
    return mapBackendOrderToFrontend(res.data);
  },

  /** Khách không nhận được hàng: đơn đang giao quay về chờ giao để giao lại hoặc huỷ */
  reportDeliveryFailure: async (id: string, reason: DeliveryFailureReason, note?: string): Promise<Order> => {
    const res = await apiClient.post<any>(`/orders/${id}/delivery-failure`, { reason, ...(note ? { note } : {}) });
    return mapBackendOrderToFrontend(res.data);
  },

  getOrderActivities: async (id: string): Promise<OrderActivity[]> => {
    const res = await apiClient.get<OrderActivity[]>(`/orders/${id}/activities`);
    return Array.isArray(res.data) ? res.data : [];
  },

  createPayment: async (payload: CreatePaymentPayload): Promise<CreatePaymentResponse> => {
    const res = await apiClient.post<CreatePaymentResponse>("/payments/create", payload, {
      // Cổng thanh toán có thể phản hồi chậm hơn 10 giây mặc định
      timeout: 30000,
    });
    return res.data;
  },

  getPublicReviews: async (): Promise<OrderReview[]> => {
    try {
      const res = await apiClient.get<OrderReview[]>("/orders/reviews/public");
      return Array.isArray(res.data) ? res.data : [];
    } catch {
      return [];
    }
  },

  getOrderReview: async (orderId: string): Promise<OrderReview | null> => {
    try {
      const res = await apiClient.get<OrderReview | null>(`/orders/${orderId}/review`);
      return res.data || null;
    } catch {
      return null;
    }
  },

  submitOrderReview: async (
    orderId: string,
    payload: { rating: number; comment: string; customerName?: string }
  ): Promise<OrderReview> => {
    const res = await apiClient.post<OrderReview>(`/orders/${orderId}/review`, payload);
    return res.data;
  },
};

export default orderApi;

/** Các dòng giảm giá để hiện trong phần tổng tiền: mỗi mã một dòng, đơn cũ gộp một dòng */
export function getOrderDiscountLines(
  order: Pick<Order, "voucher_code" | "applied_vouchers">,
  discount: number,
): { label: string; amount: number }[] {
  if (order.applied_vouchers?.length) {
    return order.applied_vouchers.map((v) => ({ label: `Giảm giá voucher (${v.code})`, amount: v.discountAmount }));
  }
  if (discount <= 0) return [];
  return [{ label: `Giảm giá voucher${order.voucher_code ? ` (${order.voucher_code})` : ""}`, amount: discount }];
}
