export type SeleniumUserRole = "ADMIN" | "BRANCH_MANAGER" | "STAFF" | "CUSTOMER";

const FALLBACK_SEED_PASSWORD = process.env.SELENIUM_SEED_PASSWORD || process.env.SEED_PASSWORD || "";

/** Mật khẩu chỉ lấy từ biến môi trường, cùng tên biến với .env của CSM-BE. Không ghi mật khẩu vào repo. */
function rolePassword(role: "ADMIN" | "MANAGER" | "STAFF" | "CUSTOMER"): string {
  const password =
    process.env[`SELENIUM_${role}_PASSWORD`] ||
    process.env[`E2E_${role}_PASSWORD`] ||
    process.env[`SEED_${role}_PASSWORD`] ||
    FALLBACK_SEED_PASSWORD;
  if (!password) {
    throw new Error(`Thiếu mật khẩu demo: đặt SEED_PASSWORD hoặc SEED_${role}_PASSWORD (giống .env của CSM-BE)`);
  }
  return password;
}

export const SELENIUM_CONFIG = {
  baseUrl: (process.env.SELENIUM_BASE_URL || "http://localhost:3000").replace(/\/+$/, ""),
  apiBaseUrl: (process.env.SELENIUM_API_URL || "http://localhost:8000/api/v1").replace(/\/+$/, ""),
  headless: process.env.SELENIUM_HEADLESS === "true" || process.env.CI === "true",
  timeoutMs: Number(process.env.SELENIUM_TIMEOUT_MS) || 15_000,
  adminEmail: process.env.SELENIUM_ADMIN_EMAIL || process.env.E2E_ADMIN_EMAIL || "admin@csm.vn",
  adminPassword: rolePassword("ADMIN"),
  managerEmail: process.env.SELENIUM_MANAGER_EMAIL || process.env.E2E_MANAGER_EMAIL || "manager.q1@csm.vn",
  managerPassword: rolePassword("MANAGER"),
  staffEmail: process.env.SELENIUM_STAFF_EMAIL || "staff.q1@csm.vn",
  staffPassword: rolePassword("STAFF"),
  customerEmail: process.env.SELENIUM_CUSTOMER_EMAIL || "customer1@csm.vn",
  customerPassword: rolePassword("CUSTOMER"),
};

export const ROLE_CREDENTIALS: Record<SeleniumUserRole, { email: string; password: string }> = {
  ADMIN: {
    email: SELENIUM_CONFIG.adminEmail,
    password: SELENIUM_CONFIG.adminPassword,
  },
  BRANCH_MANAGER: {
    email: SELENIUM_CONFIG.managerEmail,
    password: SELENIUM_CONFIG.managerPassword,
  },
  STAFF: {
    email: SELENIUM_CONFIG.staffEmail,
    password: SELENIUM_CONFIG.staffPassword,
  },
  CUSTOMER: {
    email: SELENIUM_CONFIG.customerEmail,
    password: SELENIUM_CONFIG.customerPassword,
  },
};

export function resolvePasswordForEmail(email: string, explicitPassword?: string): string {
  if (explicitPassword && explicitPassword.length > 0) {
    return explicitPassword;
  }
  const normalized = (email || "").trim().toLowerCase();
  if (normalized.startsWith("admin@")) return SELENIUM_CONFIG.adminPassword;
  if (normalized.startsWith("manager.")) return SELENIUM_CONFIG.managerPassword;
  if (normalized.startsWith("staff.")) return SELENIUM_CONFIG.staffPassword;
  if (normalized.startsWith("customer")) return SELENIUM_CONFIG.customerPassword;
  return SELENIUM_CONFIG.customerPassword;
}
