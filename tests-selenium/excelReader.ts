import fs from "node:fs";
import JSZip from "jszip";
import { resolvePasswordForEmail } from "./config";

/** Ký hiệu trong Excel thay cho mật khẩu thật của tài khoản ở cùng dòng (lấy từ biến môi trường) */
const DEMO_PASSWORD = "{{MAT_KHAU_DEMO}}";
const DEMO_PASSWORD_LOWER = "{{MAT_KHAU_DEMO_VIET_THUONG}}";

function fillDemoPassword(record: Record<string, string>): void {
  const email = Object.values(record).find((v) => /^\s*\S+@csm\.vn\s*$/i.test(v)) || "";
  for (const key of Object.keys(record)) {
    if (!record[key].includes("{{MAT_KHAU_DEMO")) continue;
    const password = resolvePasswordForEmail(email);
    record[key] = record[key]
      .replace(DEMO_PASSWORD_LOWER, () => password.toLowerCase())
      .replace(DEMO_PASSWORD, () => password);
  }
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) =>
      String.fromCodePoint(parseInt(hex, 16))
    )
    .replace(/&#(\d+);/g, (_, dec: string) =>
      String.fromCodePoint(parseInt(dec, 10))
    )
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

function colLettersToIndex(letters: string): number {
  let index = 0;
  for (let i = 0; i < letters.length; i += 1) {
    index = index * 26 + (letters.charCodeAt(i) - 64);
  }
  return index - 1;
}

function parseSharedStrings(xml: string): string[] {
  const strings: string[] = [];
  const siRegex = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
  let siMatch: RegExpExecArray | null;

  while ((siMatch = siRegex.exec(xml)) !== null) {
    const inner = siMatch[1];
    const tRegex = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
    let combined = "";
    let tMatch: RegExpExecArray | null;
    while ((tMatch = tRegex.exec(inner)) !== null) {
      combined += decodeXmlEntities(tMatch[1]);
    }
    strings.push(combined);
  }
  return strings;
}

function parseSheetRows(sheetXml: string, sharedStrings: string[]): string[][] {
  const rows: string[][] = [];
  const rowRegex = /<row\b[^>]*>([\s\S]*?)<\/row>/g;
  let rowMatch: RegExpExecArray | null;

  while ((rowMatch = rowRegex.exec(sheetXml)) !== null) {
    const rowContent = rowMatch[1];
    const cells: string[] = [];
    const cellRegex = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
    let cellMatch: RegExpExecArray | null;

    while ((cellMatch = cellRegex.exec(rowContent)) !== null) {
      const attrs = cellMatch[1];
      const body = cellMatch[2] || "";

      const refMatch = /\br="([A-Z]+)\d+"/.exec(attrs);
      const colIndex = refMatch ? colLettersToIndex(refMatch[1]) : cells.length;
      const typeMatch = /\bt="([^"]+)"/.exec(attrs);
      const cellType = typeMatch ? typeMatch[1] : "";

      let value = "";
      if (cellType === "s") {
        const vMatch = /<v>(\d+)<\/v>/.exec(body);
        if (vMatch) {
          value = sharedStrings[Number(vMatch[1])] ?? "";
        }
      } else if (cellType === "inlineStr") {
        const tRegex = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
        let tMatch: RegExpExecArray | null;
        while ((tMatch = tRegex.exec(body)) !== null) {
          value += decodeXmlEntities(tMatch[1]);
        }
      } else {
        const vMatch = /<v>([\s\S]*?)<\/v>/.exec(body);
        if (vMatch) {
          value = decodeXmlEntities(vMatch[1]);
        }
      }

      while (cells.length <= colIndex) {
        cells.push("");
      }
      cells[colIndex] = value;
    }

    if (cells.some((c) => c.trim() !== "")) {
      rows.push(cells);
    }
  }

  return rows;
}

/**
 * Đọc sheet đầu tiên của file .xlsx thành mảng object theo dòng tiêu đề (row 1).
 * Không cần cài thêm thư viện ngoài (tận dụng jszip có sẵn của selenium-webdriver).
 */
export async function readExcelObjects(
  filePath: string
): Promise<Record<string, string>[]> {
  const buffer = fs.readFileSync(filePath);
  const zip = await JSZip.loadAsync(buffer);

  const sharedStringsFile = zip.file("xl/sharedStrings.xml");
  const sharedStrings = sharedStringsFile
    ? parseSharedStrings(await sharedStringsFile.async("string"))
    : [];

  const sheetFile = zip.file("xl/worksheets/sheet1.xml");
  if (!sheetFile) {
    throw new Error(`Không tìm thấy sheet1.xml trong file Excel: ${filePath}`);
  }

  const sheetXml = await sheetFile.async("string");
  const rows = parseSheetRows(sheetXml, sharedStrings);
  if (rows.length < 2) {
    return [];
  }

  const headers = rows[0].map((h) => h.trim());
  const records: Record<string, string>[] = [];

  for (let i = 1; i < rows.length; i += 1) {
    const row = rows[i];
    const obj: Record<string, string> = {};
    for (let c = 0; c < headers.length; c += 1) {
      const key = headers[c];
      if (!key) continue;
      obj[key] = row[c] ?? "";
    }
    fillDemoPassword(obj);
    records.push(obj);
  }

  return records;
}
