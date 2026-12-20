import { By } from "selenium-webdriver";
import {
  ROLE_CREDENTIALS,
  SELENIUM_CONFIG,
  SeleniumUserRole,
  resolvePasswordForEmail,
} from "../config";
import { BasePage } from "./BasePage";

export const DEFAULT_SEED_PASSWORD = SELENIUM_CONFIG.seedPassword;

/**
 * Page Object cho luồng xác thực (Đăng nhập, Đăng xuất, Quên mật khẩu, Hồ sơ).
 */
export class AuthPage extends BasePage {
  private currentEmail = "";

  async loginAs(
    email: string,
    password?: string
  ): Promise<void> {
    const finalPassword = resolvePasswordForEmail(email, password);
    await this.open("/login");
    await this.resetSession();
    await this.open("/login");

    await this.fill(By.id("login-email"), email);
    await this.fill(By.id("login-password"), finalPassword);
    await this.click(By.css('form:has(#login-email) button[type="submit"]'));
    await this.waitUrlExcludes(
      "/login",
      `Đăng nhập thất bại cho tài khoản ${email}`
    );
    this.currentEmail = email;
  }

  async loginAsRole(role: SeleniumUserRole): Promise<void> {
    const creds = ROLE_CREDENTIALS[role];
    await this.loginAs(creds.email, creds.password);
  }

  async ensureLoggedIn(
    email: string,
    password?: string
  ): Promise<void> {
    if (this.currentEmail === email) return;
    await this.loginAs(email, password);
  }

  async ensureRole(role: SeleniumUserRole): Promise<void> {
    const creds = ROLE_CREDENTIALS[role];
    await this.ensureLoggedIn(creds.email, creds.password);
  }

  async ensureGuest(): Promise<void> {
    await this.open("/");
    await this.resetSession();
    this.currentEmail = "";
  }

  async clearSession(): Promise<void> {
    await this.ensureGuest();
  }

  getLoggedEmail(): string {
    return this.currentEmail;
  }
}
