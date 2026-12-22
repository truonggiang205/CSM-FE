import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const TEST_CASE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "test-case");

/** Đổi tên bộ test (login, admin-order...) thành đường dẫn file; không truyền tên nào thì lấy tất cả. */
export function resolveTestFiles(names: string[]): string[] {
  const suites = fs.readdirSync(TEST_CASE_DIR).sort();
  const unknown = names.filter((name) => !suites.includes(name));
  if (unknown.length > 0) {
    throw new Error(`Không có bộ test: ${unknown.join(", ")}. Các bộ hiện có: ${suites.join(", ")}`);
  }
  return (names.length > 0 ? names : suites).map((name) =>
    path.join(TEST_CASE_DIR, name, `${name}.selenium.test.ts`)
  );
}
