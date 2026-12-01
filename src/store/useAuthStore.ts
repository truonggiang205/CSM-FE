import { create } from "zustand";
import axios from "axios";
import { queryClient } from "../lib/queryClient";

export type Role = "CUSTOMER" | "STAFF" | "BRANCH_MANAGER" | "ADMIN";

export interface User {
  id: string;
  email: string;
  /** @deprecated dùng fullName (BE trả về fullName) */
  name?: string;
  fullName?: string;
  phone?: string | null;
  avatarUrl?: string | null;
  role: Role;
  branch_id?: string | null;
}

interface AuthState {
  user: User | null;
  token: string | null;
  refreshToken: string | null;
  isAuthenticated: boolean;
  setAuth: (user: User, token: string, refreshToken?: string) => void;
  setTokens: (token: string, refreshToken?: string) => void;
  /** Cập nhật một phần thông tin user đang đăng nhập (sau khi sửa hồ sơ) */
  updateUser: (patch: Partial<User>) => void;
  /** Đăng xuất: thu hồi phiên trên server (nếu được), xoá token và cache dữ liệu của tài khoản */
  logout: () => void;
  loginAsRole?: (role: Role) => Promise<void>;
  toggleTestRole?: () => Promise<void>;
}

/**
 * Dữ liệu gắn với một tài khoản lưu ở trình duyệt (giỏ hàng, sản phẩm yêu thích...).
 * Các store tự đăng ký hàm xoá ở đây để tránh import vòng; gọi khi đăng xuất hoặc đổi sang tài khoản khác,
 * để người đăng nhập sau không thấy dữ liệu của tài khoản trước.
 */
const userScopedResetters: Array<() => void> = [];
export function registerUserScopedReset(fn: () => void) {
  userScopedResetters.push(fn);
}
const USER_SCOPED_STORAGE_KEYS = ["csm-cart-storage", "csm-wishlist-storage"];
function resetUserScopedData() {
  queryClient.clear();
  // Xoá cả bản lưu trên trình duyệt, phòng khi store chưa được nạp ở trang hiện tại
  for (const key of USER_SCOPED_STORAGE_KEYS) {
    try {
      localStorage.removeItem(key);
    } catch {
      // private mode / bị chặn lưu trữ
    }
  }
  for (const fn of userScopedResetters) {
    try {
      fn();
    } catch {
      // bỏ qua: một store lỗi không được chặn việc đăng xuất
    }
  }
}

const API_BASE_URL = import.meta.env.VITE_API_URL || "http://localhost:8000/api/v1";
const LOCAL_USER_KEY = "csm_auth_user";
const LOCAL_TOKEN_KEY = "csm_access_token";
const LOCAL_REFRESH_KEY = "csm_refresh_token";

const getSavedUser = (): User | null => {
  try {
    const raw = localStorage.getItem(LOCAL_USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

const initialUser: User | null = getSavedUser();
const initialToken: string | null = localStorage.getItem(LOCAL_TOKEN_KEY) || null;
const initialRefreshToken: string | null = localStorage.getItem(LOCAL_REFRESH_KEY) || null;

export const useAuthStore = create<AuthState>((set, get) => {
  const store: AuthState = {
    user: initialUser,
    token: initialToken,
    refreshToken: initialRefreshToken,
    isAuthenticated: !!initialToken && !!initialUser,

    setAuth: (user, token, refreshToken) => {
      const prevUserId = get().user?.id;
      if (prevUserId && prevUserId !== user.id) {
        // Đăng nhập thẳng sang tài khoản khác mà không qua đăng xuất
        resetUserScopedData();
      }
      localStorage.setItem(LOCAL_USER_KEY, JSON.stringify(user));
      localStorage.setItem(LOCAL_TOKEN_KEY, token);
      if (refreshToken) {
        localStorage.setItem(LOCAL_REFRESH_KEY, refreshToken);
      }
      set({
        user,
        token,
        refreshToken: refreshToken || get().refreshToken,
        isAuthenticated: true,
      });
    },

    setTokens: (token, refreshToken) => {
      localStorage.setItem(LOCAL_TOKEN_KEY, token);
      if (refreshToken) {
        localStorage.setItem(LOCAL_REFRESH_KEY, refreshToken);
      }
      set({
        token,
        refreshToken: refreshToken || get().refreshToken,
        isAuthenticated: true,
      });
    },

    updateUser: (patch) => {
      const current = get().user;
      if (!current) return;
      const next = { ...current, ...patch };
      localStorage.setItem(LOCAL_USER_KEY, JSON.stringify(next));
      set({ user: next });
    },

    logout: () => {
      const refreshToken = get().refreshToken;
      if (refreshToken) {
        // Thu hồi refresh token trên server; lỗi mạng cũng không chặn việc đăng xuất ở máy khách
        axios.post(`${API_BASE_URL}/auth/logout`, { refreshToken }).catch(() => undefined);
      }
      localStorage.removeItem(LOCAL_USER_KEY);
      localStorage.removeItem(LOCAL_TOKEN_KEY);
      localStorage.removeItem(LOCAL_REFRESH_KEY);
      set({ user: null, token: null, refreshToken: null, isAuthenticated: false });
      // Không để dữ liệu (hồ sơ, đơn hàng, giỏ hàng, yêu thích...) của tài khoản cũ hiện cho người đăng nhập sau
      resetUserScopedData();
    },
  };

  if (import.meta.env.DEV) {
    store.loginAsRole = async (role: Role) => {
      let email = "customer@csm.vn";
      let password = "Customer@123456";
      if (role === "BRANCH_MANAGER") {
        email = "manager.q1@csm.vn";
        password = "Manager@123456";
      } else if (role === "ADMIN") {
        email = "admin@csm.vn";
        password = "Admin@123456";
      } else if (role === "STAFF") {
        email = "staff.q1@csm.vn";
        password = "Staff@123456";
      }

      const res = await axios.post(`${API_BASE_URL}/auth/login`, { email, password });
      const { user, accessToken, refreshToken } = res.data;
      get().setAuth(user, accessToken, refreshToken);
    };

    store.toggleTestRole = async () => {
      const currentRole = get().user?.role;
      const targetRole: Role = currentRole === "BRANCH_MANAGER" ? "ADMIN" : "BRANCH_MANAGER";
      try {
        if (store.loginAsRole) {
          await store.loginAsRole(targetRole);
        }
      } catch (err) {
        console.error("Lỗi khi chuyển đổi vai trò kiểm thử:", err);
      }
    };
  }

  return store;
});

// Đồng bộ đăng nhập/đăng xuất giữa các tab: tab khác đổi localStorage thì cập nhật theo
if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key !== LOCAL_TOKEN_KEY && e.key !== LOCAL_USER_KEY && e.key !== LOCAL_REFRESH_KEY && e.key !== null) return;
    const token = localStorage.getItem(LOCAL_TOKEN_KEY);
    const user = getSavedUser();
    const refreshToken = localStorage.getItem(LOCAL_REFRESH_KEY);
    const prev = useAuthStore.getState();
    if (!token || !user) {
      if (prev.isAuthenticated) {
        useAuthStore.setState({ user: null, token: null, refreshToken: null, isAuthenticated: false });
        resetUserScopedData();
      }
      return;
    }
    if (prev.user?.id && prev.user.id !== user.id) {
      resetUserScopedData();
    }
    useAuthStore.setState({ user, token, refreshToken, isAuthenticated: true });
  });
}
