import apiClient from "./apiClient";
import type { OrderReview, Paginated } from "./orderApi";

export type ReviewType = "PRODUCT" | "ORDER";
export type ReviewStatusFilter = "ALL" | "VISIBLE" | "HIDDEN" | "UNREPLIED";

export interface ProductRating {
  productId: string;
  average: number;
  count: number;
}

/** Đánh giá hiện ở trang sản phẩm (BE đã viết tắt tên khách, không có mã khách và mã đơn) */
export interface PublicProductReview {
  id: string;
  customer_name: string;
  rating: number;
  comment: string;
  admin_reply?: string | null;
  replied_at?: string | null;
  created_at: string;
}

export interface ProductReviewPage extends Paginated<PublicProductReview> {
  average: number;
  count: number;
  distribution: Record<string, number>;
}

export interface ReviewModeration {
  is_hidden: boolean;
  admin_reply?: string | null;
  replied_at?: string | null;
  replied_by?: string | null;
}

/** Đánh giá sản phẩm của chính khách đang đăng nhập, hoặc admin xem */
export interface ProductReview extends PublicProductReview, ReviewModeration {
  product_id: string;
  product_name: string;
  order_id: string;
  user_id: string;
}

export type AdminReview = ReviewModeration & (ProductReview | OrderReview);

export const reviewApi = {
  getRatings: async (): Promise<ProductRating[]> => {
    const res = await apiClient.get<ProductRating[]>("/orders/reviews/public/products");
    return Array.isArray(res.data) ? res.data : [];
  },

  getProductReviews: async (
    productId: string,
    params: { page: number; limit: number; rating?: number },
  ): Promise<ProductReviewPage> => {
    const res = await apiClient.get<ProductReviewPage>(`/orders/reviews/public/products/${productId}`, { params });
    return res.data;
  },

  getMyReviews: async (): Promise<ProductReview[]> => {
    const res = await apiClient.get<ProductReview[]>("/orders/reviews/my");
    return Array.isArray(res.data) ? res.data : [];
  },

  getMyProductReview: async (productId: string): Promise<{ canReview: boolean; review: ProductReview | null }> => {
    const res = await apiClient.get<{ canReview: boolean; review: ProductReview | null }>(`/orders/reviews/my/${productId}`);
    return res.data;
  },

  /** Viết mới hoặc sửa đánh giá đã viết */
  saveMyProductReview: async (productId: string, payload: { rating: number; comment: string }): Promise<ProductReview> => {
    const res = await apiClient.put<ProductReview>(`/orders/reviews/my/${productId}`, payload);
    return res.data;
  },

  getAdminReviews: async (params: {
    type: ReviewType;
    status?: Exclude<ReviewStatusFilter, "ALL">;
    rating?: number;
    search?: string;
    page: number;
    limit: number;
  }): Promise<Paginated<AdminReview>> => {
    const res = await apiClient.get<Paginated<AdminReview>>("/orders/reviews/admin", { params });
    return res.data;
  },

  moderate: async (type: ReviewType, id: string, payload: { isHidden?: boolean; reply?: string }): Promise<AdminReview> => {
    const res = await apiClient.patch<AdminReview>(`/orders/reviews/admin/${type}/${id}`, payload);
    return res.data;
  },
};
