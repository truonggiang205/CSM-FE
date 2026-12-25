import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { productApi } from "../api/productApi";
import { registerUserScopedReset, useAuthStore } from "./useAuthStore";

interface WishlistState {
  productIds: string[];
  /** Món khách bấm tim lúc chưa đăng nhập, chờ đưa lên tài khoản khi đăng nhập */
  guestIds: string[];
  synced: boolean;
  /** Đưa món đã thích lúc chưa đăng nhập lên tài khoản rồi lấy danh sách của tài khoản về */
  syncFromServer: () => Promise<void>;
  /** Trả về true nếu vừa thêm, false nếu vừa bỏ. Lưu lên tài khoản không được thì trả lại như cũ và ném lỗi. */
  toggle: (productId: string) => Promise<boolean>;
}

const without = (ids: string[], id: string) => ids.filter((x) => x !== id);
const withId = (ids: string[], id: string) => [id, ...without(ids, id)];

export const useWishlistStore = create<WishlistState>()(
  persist(
    (set, get) => ({
      productIds: [],
      guestIds: [],
      synced: false,

      syncFromServer: async () => {
        const userId = useAuthStore.getState().user?.id;
        for (const id of [...get().guestIds].reverse()) {
          try {
            await productApi.setWishlisted(id, true);
          } catch (err: any) {
            // Sản phẩm đã bị xoá (404) thì bỏ qua; lỗi khác giữ lại cho lần sau
            if (err?.response?.status !== 404) throw err;
          }
          set((s) => ({ guestIds: without(s.guestIds, id) }));
        }
        const productIds = await productApi.getMyWishlist();
        // Khách đã đăng xuất hoặc đổi tài khoản trong lúc chờ
        if (useAuthStore.getState().user?.id !== userId) return;
        set({ productIds, synced: true });
      },

      toggle: async (productId) => {
        const added = !get().productIds.includes(productId);
        const apply = (on: boolean) =>
          set((s) => ({ productIds: on ? withId(s.productIds, productId) : without(s.productIds, productId) }));
        apply(added);

        if (!useAuthStore.getState().isAuthenticated) {
          set((s) => ({ guestIds: added ? withId(s.guestIds, productId) : without(s.guestIds, productId) }));
          return added;
        }
        try {
          await productApi.setWishlisted(productId, added);
        } catch (err) {
          apply(!added);
          throw err;
        }
        return added;
      },
    }),
    {
      name: "csm-wishlist-storage",
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({ productIds: state.productIds, guestIds: state.guestIds }),
      // Bản cũ không phân biệt món thích lúc chưa đăng nhập: đưa hết lên tài khoản một lần để không mất
      migrate: (old) => {
        const productIds = (old as Partial<WishlistState> | undefined)?.productIds ?? [];
        return { productIds, guestIds: productIds } as WishlistState;
      },
    }
  )
);

// Đăng xuất / đổi tài khoản: xoá danh sách yêu thích của tài khoản cũ khỏi trình duyệt
registerUserScopedReset(() => useWishlistStore.setState({ productIds: [], guestIds: [], synced: false }));
