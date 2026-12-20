import { spawn } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const tsxCliPath = require.resolve("tsx/cli");

const args = [tsxCliPath, "--test", ...process.argv.slice(2)];
if (args.length === 2) {
  args.push("tests-selenium/**/*.selenium.test.ts");
}

const child = spawn(process.execPath, args, {
  stdio: "inherit",
  env: {
    ...process.env,
    SELENIUM_HEADLESS: "true",
  },
});

child.on("exit", (code) => {
  process.exit(code ?? 1);
});
