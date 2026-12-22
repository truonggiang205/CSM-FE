/**
 * Chạy test Selenium:
 *   npm run test:selenium                          tất cả, có mở cửa sổ Chrome
 *   npm run test:selenium:headless -- login        chỉ bộ "login", chạy ngầm
 * Các bộ dùng chung một database nên chạy lần lượt.
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { resolveTestFiles } from "./testFiles";

const tsxCliPath = createRequire(import.meta.url).resolve("tsx/cli");
const args = process.argv.slice(2);
const names = args.filter((a) => !a.startsWith("-"));

const child = spawn(
  process.execPath,
  [tsxCliPath, "--test", "--test-concurrency=1", ...resolveTestFiles(names)],
  {
    stdio: "inherit",
    env: { ...process.env, ...(args.includes("--headless") ? { SELENIUM_HEADLESS: "true" } : {}) },
  }
);
child.on("exit", (code) => process.exit(code ?? 1));
