import apiClient from "./apiClient";

/** Thông báo trong ứng dụng, tạo từ sự kiện đơn hàng (RabbitMQ -> notification-service) */
export interface AppNotification {
  id: string;
  type: string;
  title: string;
  message: string;
  order_id?: string | null;
  link?: string | null;
  is_read: boolean;
  read_at?: string | null;
  created_at: string;
}

export interface NotificationList {
  items: AppNotification[];
  unread: number;
}

export const notificationApi = {
  getMy: async (limit = 10): Promise<NotificationList> => {
    const res = await apiClient.get<NotificationList>("/notifications/my", { params: { limit } });
    return { items: res.data?.items ?? [], unread: Number(res.data?.unread) || 0 };
  },
  markRead: async (id: string) => {
    await apiClient.patch(`/notifications/${id}/read`);
  },
  markAllRead: async () => {
    await apiClient.patch("/notifications/my/read-all");
  },
};

/** "vừa xong", "5 phút trước", "3 giờ trước", "2 ngày trước", quá 7 ngày thì hiện ngày */
export function timeAgoVN(input: string, now: number = Date.now()): string {
  const t = new Date(input).getTime();
  if (!Number.isFinite(t)) return "";
  const diff = Math.max(0, Math.floor((now - t) / 1000));
  if (diff < 60) return "vừa xong";
  if (diff < 3600) return `${Math.floor(diff / 60)} phút trước`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} giờ trước`;
  if (diff < 7 * 86400) return `${Math.floor(diff / 86400)} ngày trước`;
  return new Date(t).toLocaleDateString("vi-VN");
}
