import { spawn } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const tsxCliPath = require.resolve("tsx/cli");

interface TestCaseResult {
  name: string;
  status: "PASS" | "FAIL" | "SKIP";
  durationMs: number;
  error?: string;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function parseTapOutput(tapText: string): TestCaseResult[] {
  const results: TestCaseResult[] = [];
  const lines = tapText.split(/\r?\n/);

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    // Chỉ lấy subtest (thụt lề 4 spaces) hoặc top-level test không phải suite
    const match = /^\s{4}(ok|not ok)\s+\d+\s+-\s+(.+?)(?:\s+#\s*(SKIP|TODO).*)?$/.exec(line);
    if (!match) continue;

    const ok = match[1] === "ok";
    const name = match[2].trim();
    const directive = match[3];
    const status: "PASS" | "FAIL" | "SKIP" = directive
      ? "SKIP"
      : ok
        ? "PASS"
        : "FAIL";

    let durationMs = 0;
    const errorLines: string[] = [];

    // Đọc YAML block (--- ... ...) ngay bên dưới nếu có
    if (lines[i + 1]?.trim() === "---") {
      i += 2;
      while (i < lines.length && lines[i].trim() !== "...") {
        const yLine = lines[i];
        const durMatch = /duration_ms:\s*([\d.]+)/.exec(yLine);
        if (durMatch) {
          durationMs = Math.round(Number(durMatch[1]));
        } else if (status === "FAIL") {
          errorLines.push(yLine.trim());
        }
        i += 1;
      }
    }

    results.push({
      name,
      status,
      durationMs,
      error: errorLines.length > 0 ? errorLines.join("\n") : undefined,
    });
  }

  return results;
}

function buildHtmlReport(
  results: TestCaseResult[],
  totalDurationMs: number,
  screenshotsDir: string,
  runStartTime: number
): string {
  const pass = results.filter((r) => r.status === "PASS").length;
  const fail = results.filter((r) => r.status === "FAIL").length;
  const skip = results.filter((r) => r.status === "SKIP").length;
  const executed = pass + fail;
  const passRate = executed > 0 ? ((pass / executed) * 100).toFixed(2) : "0.00";
  const failRate = executed > 0 ? ((fail / executed) * 100).toFixed(2) : "0.00";

  const recentScreenshots = fs.existsSync(screenshotsDir)
    ? fs
        .readdirSync(screenshotsDir)
        .filter((f) => f.endsWith(".png"))
        .filter((f) => {
          const stat = fs.statSync(path.join(screenshotsDir, f));
          return stat.mtimeMs >= runStartTime - 2000;
        })
    : [];

  const rowsHtml = results
    .map((r, idx) => {
      const badgeColor =
        r.status === "PASS"
          ? "#166534;background:#dcfce7"
          : r.status === "FAIL"
            ? "#991b1b;background:#fee2e2"
            : "#854d0e;background:#fef9c3";

      const tcIdMatch = /(TC_\d+)/.exec(r.name);
      const matchedShot =
        r.status === "FAIL" && tcIdMatch
          ? recentScreenshots.find((f) => f.includes(tcIdMatch[1]))
          : undefined;
      const shotLink = matchedShot
        ? `<a href="../selenium-screenshots/${encodeURIComponent(matchedShot)}" target="_blank">Xem ảnh lỗi</a>`
        : "—";

      return `
        <tr>
          <td style="text-align:center">${idx + 1}</td>
          <td><strong>${escapeHtml(r.name)}</strong>${
            r.error
              ? `<pre style="margin:6px 0 0;padding:8px;background:#fef2f2;border-radius:8px;font-size:11px;white-space:pre-wrap;color:#7f1d1d">${escapeHtml(r.error)}</pre>`
              : ""
          }</td>
          <td style="text-align:center"><span style="padding:3px 10px;border-radius:999px;font-weight:700;font-size:12px;color:${badgeColor}">${r.status}</span></td>
          <td style="text-align:right">${r.durationMs} ms</td>
          <td style="text-align:center">${shotLink}</td>
        </tr>`;
    })
    .join("\n");

  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <title>CSM Selenium Automation Test Report</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; margin: 24px; background: #f8faf9; color: #1f2937; }
    h1 { margin: 0 0 6px; color: #14532d; }
    .meta { color: #6b7280; font-size: 13px; margin-bottom: 20px; }
    .cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 12px; margin-bottom: 24px; }
    .card { background: #fff; border: 1px solid #d1e7dd; border-radius: 14px; padding: 14px 16px; }
    .card .label { font-size: 12px; color: #6b7280; }
    .card .val { font-size: 24px; font-weight: 800; margin-top: 4px; }
    table { width: 100%; border-collapse: collapse; background: #fff; border-radius: 14px; overflow: hidden; border: 1px solid #d1e7dd; }
    th, td { padding: 10px 12px; border-bottom: 1px solid #e5e7eb; font-size: 13px; vertical-align: top; }
    th { background: #387b5b; color: #fff; text-align: left; }
  </style>
</head>
<body>
  <h1>Báo Cáo Kiểm Thử Tự Động Selenium — CSM</h1>
  <div class="meta">Thời điểm xuất: ${new Date().toLocaleString("vi-VN")} · Tổng thời gian thực thi: ${(totalDurationMs / 1000).toFixed(2)}s</div>
  <div class="cards">
    <div class="card"><div class="label">Tổng Test Case</div><div class="val">${results.length}</div></div>
    <div class="card"><div class="label">Đã chạy</div><div class="val">${executed}</div></div>
    <div class="card"><div class="label">PASS</div><div class="val" style="color:#166534">${pass}</div></div>
    <div class="card"><div class="label">FAIL</div><div class="val" style="color:#991b1b">${fail}</div></div>
    <div class="card"><div class="label">SKIP</div><div class="val" style="color:#854d0e">${skip}</div></div>
    <div class="card"><div class="label">Pass Rate</div><div class="val" style="color:#166534">${passRate}%</div></div>
    <div class="card"><div class="label">Fail Rate</div><div class="val" style="color:#991b1b">${failRate}%</div></div>
  </div>
  <table>
    <thead>
      <tr>
        <th style="width:48px;text-align:center">#</th>
        <th>Test Case &amp; Chi tiết lỗi</th>
        <th style="width:90px;text-align:center">Kết quả</th>
        <th style="width:100px;text-align:right">Thời gian</th>
        <th style="width:110px;text-align:center">Screenshot</th>
      </tr>
    </thead>
    <tbody>${rowsHtml || '<tr><td colspan="5" style="text-align:center;color:#6b7280">Chưa có test case nào được ghi nhận.</td></tr>'}</tbody>
  </table>
</body>
</html>`;
}

const extraArgs = process.argv.slice(2);
const hasTarget = extraArgs.some((a) => !a.startsWith("-"));
const tsxArgs = [
  tsxCliPath,
  "--test",
  "--test-reporter=tap",
  ...extraArgs,
  ...(hasTarget ? [] : ["tests-selenium/**/*.selenium.test.ts"]),
];

const runStart = Date.now();
const child = spawn(process.execPath, tsxArgs, {
  env: process.env,
});

let tapOutput = "";
child.stdout.on("data", (chunk: Buffer) => {
  const str = chunk.toString("utf8");
  tapOutput += str;
  process.stdout.write(str);
});
child.stderr.on("data", (chunk: Buffer) => {
  process.stderr.write(chunk);
});

child.on("exit", (code) => {
  const durationMs = Date.now() - runStart;
  const results = parseTapOutput(tapOutput);

  const reportDir = path.resolve(process.cwd(), "logs", "selenium-report");
  const screenshotsDir = path.resolve(
    process.cwd(),
    "logs",
    "selenium-screenshots"
  );
  fs.mkdirSync(reportDir, { recursive: true });
  const reportPath = path.join(reportDir, "report.html");
  fs.writeFileSync(
    reportPath,
    buildHtmlReport(results, durationMs, screenshotsDir, runStart),
    "utf8"
  );

  const pass = results.filter((r) => r.status === "PASS").length;
  const fail = results.filter((r) => r.status === "FAIL").length;
  const skip = results.filter((r) => r.status === "SKIP").length;
  const executed = pass + fail;
  const passRate = executed > 0 ? ((pass / executed) * 100).toFixed(2) : "0.00";

  console.log("\n========================================");
  console.log(
    `BÁO CÁO SELENIUM: Total=${results.length} | PASS=${pass} | FAIL=${fail} | SKIP=${skip} | Pass Rate=${passRate}%`
  );
  console.log(`HTML Report: ${reportPath}`);
  console.log("========================================");

  process.exit(code ?? 1);
});
