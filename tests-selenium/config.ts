export type SeleniumUserRole = "ADMIN" | "BRANCH_MANAGER" | "STAFF" | "CUSTOMER";

const FALLBACK_SEED_PASSWORD =
  process.env.SEED_PASSWORD ||
  process.env.SELENIUM_SEED_PASSWORD ||
  "CsmDemo@7974bbdda2b770e44cff2dc5";

export const SELENIUM_CONFIG = {
  baseUrl: (process.env.SELENIUM_BASE_URL || "http://localhost:3000").replace(/\/+$/, ""),
  apiBaseUrl: (process.env.SELENIUM_API_URL || "http://localhost:8000/api/v1").replace(/\/+$/, ""),
  headless: process.env.SELENIUM_HEADLESS === "true" || process.env.CI === "true",
  timeoutMs: Number(process.env.SELENIUM_TIMEOUT_MS) || 15_000,
  seedPassword: FALLBACK_SEED_PASSWORD,
  adminEmail: process.env.SELENIUM_ADMIN_EMAIL || process.env.E2E_ADMIN_EMAIL || "admin@csm.vn",
  adminPassword:
    process.env.SELENIUM_ADMIN_PASSWORD ||
    process.env.E2E_ADMIN_PASSWORD ||
    FALLBACK_SEED_PASSWORD,
  managerEmail: process.env.SELENIUM_MANAGER_EMAIL || process.env.E2E_MANAGER_EMAIL || "manager.q1@csm.vn",
  managerPassword:
    process.env.SELENIUM_MANAGER_PASSWORD ||
    process.env.E2E_MANAGER_PASSWORD ||
    FALLBACK_SEED_PASSWORD,
  staffEmail: process.env.SELENIUM_STAFF_EMAIL || "staff.q1@csm.vn",
  staffPassword:
    process.env.SELENIUM_STAFF_PASSWORD ||
    FALLBACK_SEED_PASSWORD,
  customerEmail: process.env.SELENIUM_CUSTOMER_EMAIL || "customer1@csm.vn",
  customerPassword:
    process.env.SELENIUM_CUSTOMER_PASSWORD ||
    FALLBACK_SEED_PASSWORD,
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
  return SELENIUM_CONFIG.seedPassword;
}

export function requireAdminPassword(): string {
  if (!SELENIUM_CONFIG.adminPassword) {
    throw new Error(
      "Thiếu biến môi trường mật khẩu Admin: hãy đặt SELENIUM_ADMIN_PASSWORD hoặc SEED_PASSWORD trước khi chạy test."
    );
  }
  return SELENIUM_CONFIG.adminPassword;
}
