import apiClient from "./apiClient";

/** Cấu hình chung của chuỗi cửa hàng (trang Cài đặt của admin). */
export interface StoreSettings {
  storeName: string;
  hotline: string;
  supportEmail: string;
  headquarters: string;
  openingHours: string;
  baseShippingFee: number;
  freeShippingThreshold: number;
  paymentTimeoutMinutes: number;
  enableCod: boolean;
  enableMomo: boolean;
  enableZalopay: boolean;
  enableAtm: boolean;
  updatedAt?: string | null;
}

/** Dùng khi Backend chưa trả lời: trùng với giá trị mặc định phía server. */
export const DEFAULT_STORE_SETTINGS: StoreSettings = {
  storeName: "CSM Convenience Store",
  hotline: "1900 8888",
  supportEmail: "cskh@csm.vn",
  headquarters: "123 Lê Lợi, Bến Nghé, Quận 1, TP. Hồ Chí Minh",
  openingHours: "Mở cửa 24/7 cả năm",
  baseShippingFee: 15000,
  freeShippingThreshold: 150000,
  paymentTimeoutMinutes: 15,
  enableCod: true,
  enableMomo: true,
  enableZalopay: true,
  enableAtm: true,
  updatedAt: null,
};

export const settingsApi = {
  get: async (): Promise<StoreSettings> => {
    const res = await apiClient.get("/settings");
    return { ...DEFAULT_STORE_SETTINGS, ...(res.data || {}) };
  },
  update: async (payload: Omit<StoreSettings, "updatedAt">): Promise<StoreSettings> => {
    const res = await apiClient.put("/settings", payload);
    return res.data;
  },
};

/** Phí ship theo cấu hình: đơn đạt mốc thì miễn phí (giống cách server tính). */
export function computeShippingFee(subtotal: number, s: Pick<StoreSettings, "baseShippingFee" | "freeShippingThreshold">) {
  return subtotal >= s.freeShippingThreshold ? 0 : s.baseShippingFee;
}
