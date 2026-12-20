import apiClient from "./apiClient";
import { User, Role } from "../store/useAuthStore";

export interface LoginPayload {
  email: string;
  password: string;
}

export interface RegisterPayload {
  email: string;
  password: string;
  fullName?: string;
  phone?: string;
  branch_id?: string;
  /** Mã OTP 6 số gửi tới email */
  otp?: string;
}

export interface SendRegisterOtpResponse {
  message: string;
  /** Server có bắt buộc OTP không (REGISTER_REQUIRE_EMAIL_OTP) */
  required: boolean;
  /** Số giây trước khi được gửi lại mã */
  resendAfter: number;
  /** Chỉ có khi server chưa cấu hình email (môi trường dev) */
  devCode?: string;
}

export interface LoginResponse {
  accessToken: string;
  refreshToken: string;
  user: User;
  message?: string;
}

export interface UserProfile {
  id: string;
  email: string;
  role: Role;
  branch_id?: string | null;
  created_at?: string;
  updated_at?: string;
  fullName?: string;
  phone?: string | null;
  avatarUrl?: string | null;
  is_locked?: boolean;
}

export interface UpdateProfilePayload {
  fullName?: string;
  phone?: string;
}

export interface ChangePasswordPayload {
  currentPassword: string;
  newPassword: string;
}

export interface ForgotPasswordResponse {
  message: string;
  /** Chỉ có khi server chưa cấu hình email (môi trường dev) */
  devCode?: string;
}

export interface ResetPasswordPayload {
  email: string;
  code: string;
  newPassword: string;
}

export type StaffRole = "STAFF" | "BRANCH_MANAGER";
export type AssignableRole = "CUSTOMER" | StaffRole;

export interface CreateStaffAccountPayload {
  email: string;
  password: string;
  role: StaffRole;
  /** Quản lý chi nhánh bỏ trống: server tự gán chi nhánh của họ */
  branch_id?: string;
  fullName?: string;
  phone?: string;
}

export interface UpdateUserRolePayload {
  role: AssignableRole;
  branch_id?: string;
}

export const authApi = {
  login: async (payload: LoginPayload): Promise<LoginResponse> => {
    const res = await apiClient.post<LoginResponse>("/auth/login", payload);
    return res.data;
  },

  /** Bước 1 đăng ký: gửi mã OTP xác thực email */
  sendRegisterOtp: async (email: string): Promise<SendRegisterOtpResponse> => {
    const res = await apiClient.post<SendRegisterOtpResponse>("/auth/register/send-otp", { email });
    return res.data;
  },

  register: async (payload: RegisterPayload): Promise<LoginResponse> => {
    const res = await apiClient.post<LoginResponse>("/auth/register", payload);
    return res.data;
  },

  getProfile: async (): Promise<UserProfile> => {
    const res = await apiClient.get<UserProfile>("/auth/profile");
    return res.data;
  },

  updateProfile: async (
    payload: UpdateProfilePayload
  ): Promise<{ message: string; user: UserProfile }> => {
    const res = await apiClient.patch<{ message: string; user: UserProfile }>(
      "/auth/profile",
      payload
    );
    return res.data;
  },

  /** Đổi mật khẩu: server đăng xuất các thiết bị khác và trả cặp token mới cho phiên này */
  changePassword: async (
    payload: ChangePasswordPayload
  ): Promise<{ message: string; accessToken?: string; refreshToken?: string }> => {
    const res = await apiClient.patch<{ message: string; accessToken?: string; refreshToken?: string }>(
      "/auth/change-password",
      payload
    );
    return res.data;
  },

  forgotPassword: async (email: string): Promise<ForgotPasswordResponse> => {
    const res = await apiClient.post<ForgotPasswordResponse>("/auth/forgot-password", { email });
    return res.data;
  },

  resetPassword: async (payload: ResetPasswordPayload): Promise<{ message: string }> => {
    const res = await apiClient.post<{ message: string }>("/auth/reset-password", payload);
    return res.data;
  },

  uploadAvatar: async (file: File): Promise<{ message: string; user: UserProfile }> => {
    const formData = new FormData();
    formData.append("avatar", file);
    const res = await apiClient.post<{ message: string; user: UserProfile }>("/auth/avatar", formData, {
      headers: { "Content-Type": "multipart/form-data" },
    });
    return res.data;
  },

  removeAvatar: async (): Promise<{ message: string; user: UserProfile }> => {
    const res = await apiClient.delete<{ message: string; user: UserProfile }>("/auth/avatar");
    return res.data;
  },

  getUsers: async (role?: string): Promise<UserProfile[]> => {
    const res = await apiClient.get<UserProfile[]>("/auth/users", {
      params: role ? { role } : undefined,
    });
    return res.data;
  },

  setUserLockStatus: async (
    userId: string,
    is_locked: boolean
  ): Promise<{ message: string; user: UserProfile }> => {
    const res = await apiClient.patch<{ message: string; user: UserProfile }>(
      `/auth/users/${userId}/lock`,
      { is_locked }
    );
    return res.data;
  },

  /** ADMIN tạo quản lý / nhân viên mọi chi nhánh; quản lý chỉ tạo nhân viên chi nhánh mình */
  createStaffAccount: async (
    payload: CreateStaffAccountPayload
  ): Promise<{ message: string; user: UserProfile }> => {
    const res = await apiClient.post<{ message: string; user: UserProfile }>("/auth/users", payload);
    return res.data;
  },

  /** Đổi vai trò / chi nhánh (về CUSTOMER = thu hồi quyền nhân sự) */
  updateUserRole: async (
    userId: string,
    payload: UpdateUserRolePayload
  ): Promise<{ message: string; user: UserProfile }> => {
    const res = await apiClient.patch<{ message: string; user: UserProfile }>(
      `/auth/users/${userId}/role`,
      payload
    );
    return res.data;
  },
};

export default authApi;
