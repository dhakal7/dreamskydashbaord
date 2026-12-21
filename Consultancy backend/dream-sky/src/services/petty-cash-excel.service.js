const XLSX = require("xlsx");
const AppError = require("../utils/apiError");

const MAX_ROWS = 500;

function normalizeHeader(cell) {
  return String(cell ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function normalizeType(raw) {
  const cleaned = String(raw ?? "")
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, "_");
  if (["CASH_IN", "IN", "RECEIVED", "INCOME", "CR", "RECEIPT"].includes(cleaned)) return "CASH_IN";
  if (["CASH_OUT", "OUT", "EXPENSE", "SPENT", "DR", "PAYMENT", "PAID"].includes(cleaned)) return "CASH_OUT";
  return null;
}

function parseAmount(raw) {
  if (raw === null || raw === undefined || raw === "") return null;
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : null;
  const cleaned = String(raw)
    .replace(/npr|rs\.?|रू/gi, "")
    .replace(/[,\s]+/g, "")
    .trim();
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

function parseExcelDate(raw) {
  if (raw === null || raw === undefined || raw === "") return null;
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return raw.toISOString().slice(0, 10);
  }
  if (typeof raw === "number" && raw > 20000 && raw < 80000) {
    // Excel serial date
    const parsed = XLSX.SSF.parse_date_code(raw);
    if (parsed && parsed.y && parsed.m && parsed.d) {
      const y = String(parsed.y).padStart(4, "0");
      const m = String(parsed.m).padStart(2, "0");
      const d = String(parsed.d).padStart(2, "0");
      return `${y}-${m}-${d}`;
    }
  }
  const str = String(raw).trim();
  if (!str) return null;

  // Handle DD/MM/YYYY or DD-MM-YYYY
  const dmy = str.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    const p1 = Number(dmy[1]);
    const p2 = Number(dmy[2]);
    const y = Number(dmy[3]);
    // If first part > 12, definitely DD/MM/YYYY; otherwise default to DD/MM/YYYY (Nepal standard) unless p2 > 12
    const day = p2 > 12 ? p2 : p1;
    const month = p2 > 12 ? p1 : p2;
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${String(y).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    }
  }

  const dt = new Date(str);
  if (!Number.isNaN(dt.getTime())) {
    return dt.toISOString().slice(0, 10);
  }
  return null;
}

function detectHeaderMapping(rows) {
  const maxScan = Math.min(rows.length, 15);
  for (let r = 0; r < maxScan; r += 1) {
    const row = rows[r];
    if (!Array.isArray(row)) continue;
    const headers = row.map(normalizeHeader);

    const findIdx = (patterns, exclude = new Set()) =>
      headers.findIndex((h, idx) => {
        if (!h || exclude.has(idx)) return false;
        return patterns.some((p) => (p instanceof RegExp ? p.test(h) : h === p || h.includes(p)));
      });

    const used = new Set();

    const dateIdx = findIdx([/^date$/, "txn date", "entry date", "trans date", "date"], used);
    if (dateIdx !== -1) used.add(dateIdx);

    // Match reference / receipt number / bill number FIRST so "Receipt No." is never mistaken for "Cash In"
    const refIdx = findIdx(
      ["receipt no", "bill no", "voucher no", "invoice no", "ref no", /^ref$/, /^bill$/, /^voucher$/, /^invoice$/, "receipt number", "reference"],
      used
    );
    if (refIdx !== -1) used.add(refIdx);

    // Exclude balance / serial columns so they are never mistaken for amounts
    const balanceIdx = findIdx(["running balance", "closing balance", /^balance$/, "bal"], used);
    if (balanceIdx !== -1) used.add(balanceIdx);

    const snIdx = findIdx([/^s n$/, /^sn$/, /^s no$/, "serial"], used);
    if (snIdx !== -1) used.add(snIdx);

    const categoryIdx = findIdx(["category", "expense head", "account head", /^head$/, /^group$/], used);
    if (categoryIdx !== -1) used.add(categoryIdx);

    const descIdx = findIdx(["description", "particular", "remarks", "narration", "detail", "item", "memo"], used);
    if (descIdx !== -1) used.add(descIdx);

    const typeIdx = findIdx([/^type$/, "txn type", "entry type", "dr cr", "transaction type"], used);
    if (typeIdx !== -1) used.add(typeIdx);

    // Exclude payment method / mode / status columns from matching cashOut ("payment method" != "cash out")
    const nonAmountExcluded = new Set(used);
    headers.forEach((h, idx) => {
      if (/\b(method|mode|status|by|name|staff|phone|email|branch)\b/.test(h)) {
        nonAmountExcluded.add(idx);
      }
    });

    const cashInIdx = findIdx(
      ["cash in", "cash received", /^received$/, /^receipts?$/, /^income$/, /^in$/, "money in", "credit in", "deposit"],
      nonAmountExcluded
    );
    if (cashInIdx !== -1) nonAmountExcluded.add(cashInIdx);

    const cashOutIdx = findIdx(
      ["cash out", "cash paid", "expense", "spent", /^paid$/, /^payments?$/, /^out$/, "money out", "debit out", "withdrawal"],
      nonAmountExcluded
    );
    if (cashOutIdx !== -1) nonAmountExcluded.add(cashOutIdx);

    const amountIdx = findIdx([/^amount$/, "amount npr", "npr amount", "total amount", /^amount\b/], nonAmountExcluded);

    const hasDualCols = cashInIdx !== -1 || cashOutIdx !== -1;
    const hasSingleCols = typeIdx !== -1 && amountIdx !== -1;

    if (dateIdx !== -1 && (hasDualCols || hasSingleCols)) {
      return {
        headerRowIndex: r,
        mode: hasDualCols && !hasSingleCols ? "dual" : hasDualCols && amountIdx === -1 ? "dual" : "single",
        dateIdx,
        typeIdx,
        categoryIdx,
        descIdx,
        amountIdx,
        cashInIdx,
        cashOutIdx,
        refIdx,
        detectedColumns: {
          date: row[dateIdx] || null,
          description: descIdx !== -1 ? row[descIdx] : null,
          category: categoryIdx !== -1 ? row[categoryIdx] : null,
          cashIn: cashInIdx !== -1 ? row[cashInIdx] : null,
          cashOut: cashOutIdx !== -1 ? row[cashOutIdx] : null,
          amount: amountIdx !== -1 ? row[amountIdx] : null,
          type: typeIdx !== -1 ? row[typeIdx] : null,
          ref: refIdx !== -1 ? row[refIdx] : null,
        },
      };
    }
  }
  return null;
}

function isSummaryOrEmptyRow(row, mapping) {
  if (!Array.isArray(row)) return true;
  const nonEmpty = row.filter((c) => String(c ?? "").trim() !== "");
  if (nonEmpty.length === 0) return true;

  const rawDate = mapping ? String(row[mapping.dateIdx] ?? "").trim() : String(row[0] ?? "").trim();
  const joined = nonEmpty.map((c) => String(c).trim().toLowerCase()).join(" ");
  if (
    !rawDate &&
    /\b(total|subtotal|closing balance|grand total|carried forward|brought forward)\b/.test(joined)
  ) {
    return true;
  }
  return false;
}

/**
 * Parses an uploaded Excel (.xlsx, .xls) or CSV buffer into validated petty cash import rows.
 * Supports both:
 *  - Single-amount format: Date | Type | Category | Description | Amount | Ref
 *  - Accounting dual-column format: Date | Particulars/Description | Category | Cash In | Cash Out | Ref
 */
function parsePettyCashWorkbook(buffer) {
  if (!buffer || !Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw AppError.badRequest("Uploaded file is empty.", "EMPTY_FILE");
  }

  let workbook;
  try {
    workbook = XLSX.read(buffer, { type: "buffer", cellDates: true });
  } catch (err) {
    throw AppError.badRequest("Unable to read Excel/CSV file. Please check the file format.", "INVALID_EXCEL_FILE");
  }

  const sheetName = workbook.SheetNames.find((name) => {
    const s = workbook.Sheets[name];
    return s && s["!ref"];
  });

  if (!sheetName) {
    throw AppError.badRequest("The uploaded workbook contains no data.", "EMPTY_WORKBOOK");
  }

  const sheet = workbook.Sheets[sheetName];
  const rawRows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "", raw: true });
  if (!Array.isArray(rawRows) || rawRows.length === 0) {
    throw AppError.badRequest("No rows found in the spreadsheet.", "EMPTY_WORKBOOK");
  }

  const mapping = detectHeaderMapping(rawRows);
  const startIndex = mapping ? mapping.headerRowIndex + 1 : 0;
  const parsedRows = [];
  let skippedRows = 0;

  for (let i = startIndex; i < rawRows.length; i += 1) {
    const row = rawRows[i];
    if (isSummaryOrEmptyRow(row, mapping)) {
      skippedRows += 1;
      continue;
    }

    const lineNumber = i + 1;
    if (parsedRows.length >= MAX_ROWS) {
      parsedRows.push({
        lineNumber,
        valid: false,
        error: `Row limit exceeded (maximum ${MAX_ROWS} rows per import).`,
      });
      break;
    }

    if (mapping && mapping.mode === "dual") {
      const entryDate = parseExcelDate(row[mapping.dateIdx]);
      if (!entryDate) {
        // Skip note/header rows with no date and no amounts
        const maybeIn = mapping.cashInIdx !== -1 ? parseAmount(row[mapping.cashInIdx]) : null;
        const maybeOut = mapping.cashOutIdx !== -1 ? parseAmount(row[mapping.cashOutIdx]) : null;
        if ((!maybeIn || maybeIn <= 0) && (!maybeOut || maybeOut <= 0)) {
          skippedRows += 1;
          continue;
        }
        parsedRows.push({
          lineNumber,
          valid: false,
          error: `Invalid or missing date "${String(row[mapping.dateIdx] ?? "").trim()}"`,
        });
        continue;
      }

      const cashIn = mapping.cashInIdx !== -1 ? parseAmount(row[mapping.cashInIdx]) : null;
      const cashOut = mapping.cashOutIdx !== -1 ? parseAmount(row[mapping.cashOutIdx]) : null;
      const hasIn = cashIn !== null && cashIn > 0;
      const hasOut = cashOut !== null && cashOut > 0;

      if (!hasIn && !hasOut) {
        // Zero-amount / balance-only row -> skip cleanly without blocking import
        skippedRows += 1;
        continue;
      }

      const rawDesc = mapping.descIdx !== -1 ? String(row[mapping.descIdx] ?? "").trim() : "";
      const category =
        mapping.categoryIdx !== -1 && String(row[mapping.categoryIdx] ?? "").trim()
          ? String(row[mapping.categoryIdx]).trim()
          : "Misc";
      const description = rawDesc || category;
      const referenceNo =
        mapping.refIdx !== -1 && String(row[mapping.refIdx] ?? "").trim()
          ? String(row[mapping.refIdx]).trim()
          : undefined;

      // If a single Excel row has both Cash In and Cash Out, automatically split into two entries
      if (hasIn) {
        parsedRows.push({
          lineNumber,
          valid: true,
          entry: {
            entryDate,
            type: "CASH_IN",
            category,
            description,
            amount: cashIn,
            ...(referenceNo ? { referenceNo } : {}),
          },
        });
      }
      if (hasOut) {
        parsedRows.push({
          lineNumber,
          valid: true,
          entry: {
            entryDate,
            type: "CASH_OUT",
            category,
            description,
            amount: cashOut,
            ...(referenceNo ? { referenceNo } : {}),
          },
        });
      }
    } else {
      // Single-amount format (detected headers or positional fallback: date, type, category, description, amount, ref)
      const dateIdx = mapping ? mapping.dateIdx : 0;
      const typeIdx = mapping ? mapping.typeIdx : 1;
      const categoryIdx = mapping ? mapping.categoryIdx : 2;
      const descIdx = mapping ? mapping.descIdx : 3;
      const amountIdx = mapping ? mapping.amountIdx : 4;
      const refIdx = mapping ? mapping.refIdx : 5;

      const entryDate = parseExcelDate(row[dateIdx]);
      if (!entryDate) {
        parsedRows.push({
          lineNumber,
          valid: false,
          error: `Invalid date "${String(row[dateIdx] ?? "").trim()}"`,
        });
        continue;
      }

      const type = normalizeType(row[typeIdx]);
      if (!type) {
        parsedRows.push({
          lineNumber,
          valid: false,
          error: `Invalid type "${String(row[typeIdx] ?? "").trim()}" (use CASH_IN or CASH_OUT)`,
        });
        continue;
      }

      const amount = parseAmount(row[amountIdx]);
      if (amount === null || amount <= 0) {
        parsedRows.push({
          lineNumber,
          valid: false,
          error: `Invalid amount "${String(row[amountIdx] ?? "").trim()}"`,
        });
        continue;
      }

      const description = descIdx !== -1 ? String(row[descIdx] ?? "").trim() : "";
      if (!description) {
        parsedRows.push({ lineNumber, valid: false, error: "Description is required." });
        continue;
      }

      const category =
        categoryIdx !== -1 && String(row[categoryIdx] ?? "").trim()
          ? String(row[categoryIdx]).trim()
          : "Misc";
      const referenceNo =
        refIdx !== -1 && String(row[refIdx] ?? "").trim()
          ? String(row[refIdx]).trim()
          : undefined;

      parsedRows.push({
        lineNumber,
        valid: true,
        entry: {
          entryDate,
          type,
          category,
          description,
          amount,
          ...(referenceNo ? { referenceNo } : {}),
        },
      });
    }
  }

  const validCount = parsedRows.filter((r) => r.valid).length;
  return {
    sheetName,
    totalRows: parsedRows.length,
    validCount,
    invalidCount: parsedRows.length - validCount,
    skippedRows,
    detectedColumns: mapping?.detectedColumns || null,
    rows: parsedRows,
  };
}

function buildSamplePettyCashWorkbook() {
  const wb = XLSX.utils.book_new();
  const sampleData = [
    ["Date", "Particulars", "Category", "Cash In", "Cash Out", "Bill / Ref No."],
    ["2026-12-01", "Opening cash balance from office vault", "Opening Balance", 25000, "", "OPEN-01"],
    ["2026-12-02", "Tea, coffee and snacks for walk-in students", "Office Refreshments", "", 1250, "BILL-104"],
    ["2026-12-03", "A4 paper ream and printer toner", "Printing & Stationery", "", 2800, "BILL-109"],
  ];
  const ws = XLSX.utils.aoa_to_sheet(sampleData);
  ws["!cols"] = [
    { wch: 14 },
    { wch: 42 },
    { wch: 22 },
    { wch: 12 },
    { wch: 12 },
    { wch: 16 },
  ];
  XLSX.utils.book_append_sheet(wb, ws, "Petty Cash");
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
}

module.exports = {
  parsePettyCashWorkbook,
  buildSamplePettyCashWorkbook,
};
