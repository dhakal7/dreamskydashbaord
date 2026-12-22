process.env.NODE_ENV = "test";
process.env.DISABLE_OVERDUE_ESCALATION = "true";

const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const express = require("express");

const modelMethodOverrides = new Map();
const modelCache = new Map();
let paymentCallCount = 0;

function makeDefaultModelProxy(model) {
  if (modelCache.has(model)) return modelCache.get(model);
  const proxy = new Proxy(
    {},
    {
      get: (_t, method) => {
        if (typeof method === "symbol" || method === "then") return undefined;
        if (model === "payment") {
          return async () => {
            paymentCallCount += 1;
            throw new Error(`TestBooking must NEVER touch prisma.payment.${String(method)}`);
          };
        }
        const key = `${model}.${String(method)}`;
        if (modelMethodOverrides.has(key)) return modelMethodOverrides.get(key);
        return async () => {
          if (method === "count") return 0;
          if (method === "findMany" || method === "groupBy") return [];
          return null;
        };
      },
    }
  );
  modelCache.set(model, proxy);
  return proxy;
}

const mockGlobalPrisma = new Proxy(
  {},
  {
    get: (_t, prop) => {
      if (typeof prop === "symbol" || prop === "then") return undefined;
      if (prop === "$transaction") {
        return async (arg) => (Array.isArray(arg) ? Promise.all(arg) : arg(mockGlobalPrisma));
      }
      if (prop === "$disconnect" || prop === "$connect") return async () => {};
      return makeDefaultModelProxy(prop);
    },
  }
);

const prismaPath = require.resolve("../prisma");
require.cache[prismaPath] = {
  id: prismaPath,
  filename: prismaPath,
  loaded: true,
  exports: mockGlobalPrisma,
};

const { signAccessToken } = require("../utils/jwt.util");
const testBookingService = require("../services/test-booking.service");
const pettyCashService = require("../services/petty-cash.service");
const pettyCashExcelService = require("../services/petty-cash-excel.service");
const XLSX = require("xlsx");
const testBookingRoutes = require("../routes/test-booking.routes");
const pettyCashRoutes = require("../routes/petty-cash.routes");

const USERS = {
  SUPER_ADMIN: { id: "u-sa", userId: "u-sa", role: "SUPER_ADMIN", status: "ACTIVE", branchId: "br-1" },
  BRANCH_ADMIN: { id: "u-ba", userId: "u-ba", role: "BRANCH_ADMIN", status: "ACTIVE", branchId: "br-1" },
  FRONT_DESK: { id: "u-fd", userId: "u-fd", role: "FRONT_DESK", status: "ACTIVE", branchId: "br-1" },
  COUNSELOR: { id: "u-co", userId: "u-co", role: "COUNSELOR", status: "ACTIVE", branchId: "br-1" },
  TEACHER: { id: "u-te", userId: "u-te", role: "TEACHER", status: "ACTIVE", branchId: "br-1" },
  STUDENT: { id: "u-st", userId: "u-st", role: "STUDENT", status: "ACTIVE", branchId: "br-1" },
  REFERRAL_AGENT: { id: "u-ra", userId: "u-ra", role: "REFERRAL_AGENT", status: "ACTIVE", branchId: "br-1" },
};

function startTestServer() {
  const app = express();
  app.use(express.json());
  app.use("/api/test-bookings", testBookingRoutes);
  app.use("/api/petty-cash", pettyCashRoutes);
  app.use((err, _req, res, _next) => {
    res.status(err.statusCode || 500).json({
      success: false,
      code: err.code || "INTERNAL_ERROR",
      message: err.message,
    });
  });

  return new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

function httpRequest(baseUrl, method, path, { token, body } = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, baseUrl);
    const payload = body ? JSON.stringify(body) : null;
    const req = http.request(
      url,
      {
        method,
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(payload
            ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(payload) }
            : {}),
        },
      },
      (res) => {
        let raw = "";
        res.on("data", (chunk) => (raw += chunk));
        res.on("end", () => {
          let json = null;
          try {
            json = JSON.parse(raw);
          } catch {
            json = null;
          }
          resolve({ status: res.statusCode, body: json, raw });
        });
      }
    );
    req.on("error", reject);
    if (payload) req.write(payload);
    req.end();
  });
}

test("testBookingService: INTERNAL & EXTERNAL bookings, fluctuating fees, branch isolation, NEVER writes to prisma.payment", async () => {
  paymentCallCount = 0;
  const createdRows = [];
  let auditCount = 0;

  modelMethodOverrides.set("student.findUnique", async ({ where }) => {
    if (where.id === "stu-br1") {
      return {
        id: "stu-br1",
        firstName: "Aarav",
        lastName: "Shrestha",
        phone: "9841000001",
        email: "aarav@example.com",
        isActive: true,
        academicBackground: { branchId: "br-1" },
        assignedCounselor: { branchId: "br-1" },
      };
    }
    if (where.id === "stu-br2") {
      return {
        id: "stu-br2",
        firstName: "Bina",
        lastName: "Gurung",
        phone: "9841000002",
        email: "bina@example.com",
        isActive: true,
        academicBackground: { branchId: "br-2" },
        assignedCounselor: { branchId: "br-2" },
      };
    }
    return null;
  });
  modelMethodOverrides.set("testBooking.create", async ({ data }) => {
    const rec = { id: `tb-${createdRows.length + 1}`, ...data, createdAt: new Date() };
    createdRows.push(rec);
    return rec;
  });
  modelMethodOverrides.set("testBooking.findMany", async () => [...createdRows]);
  modelMethodOverrides.set("auditLog.create", async () => {
    auditCount += 1;
    return { id: `aud-${auditCount}` };
  });

  try {
    // INTERNAL booking auto-fills from student and generates receipt number
    const internal = await testBookingService.createTestBooking(
      {
        candidateType: "INTERNAL",
        studentId: "stu-br1",
        testType: "IELTS",
        testFormat: "Academic (Computer)",
        testProvider: "IDP",
        testDate: "2027-01-15",
        feeAmount: 31500,
        paidAmount: 20000,
        paymentMethod: "CASH",
      },
      USERS.FRONT_DESK
    );
    assert.equal(internal.candidateName, "Aarav Shrestha");
    assert.equal(internal.candidatePhone, "9841000001");
    assert.equal(internal.candidateEmail, "aarav@example.com");
    assert.equal(internal.feeAmount, 31500);
    assert.equal(internal.paidAmount, 20000);
    assert.equal(internal.dueAmount, 11500);
    assert.equal(internal.paymentStatus, "PARTIAL");
    assert.match(internal.receiptNumber, /^TB-\d{8}-[A-F0-9]{4}$/);

    // EXTERNAL walk-in booking with manually edited fluctuating fee
    const external = await testBookingService.createTestBooking(
      {
        candidateType: "EXTERNAL",
        candidateName: "Walk-in Sita",
        candidatePhone: "9800009999",
        testType: "PTE",
        testDate: "2027-01-20",
        examTime: "09:00 AM",
        testCenter: "Pearson Center — Kamaladi",
        feeAmount: 28750,
        paidAmount: 28750,
        paidToTestCenter: true,
        testCenterPaymentRef: "PTE-VOUCHER-77",
        paymentMethod: "ONLINE",
      },
      USERS.FRONT_DESK
    );
    assert.equal(external.studentId, null);
    assert.equal(external.dueAmount, 0);
    assert.equal(external.paidByStudent, true);
    assert.equal(external.paymentStatus, "PAID");
    assert.equal(external.examTime, "09:00 AM");
    assert.equal(external.paidToTestCenter, true);
    assert.equal(external.testCenterPaymentRef, "PTE-VOUCHER-77");
    assert.match(external.receiptNumber, /^TB-\d{8}-[A-F0-9]{4}$/);

    // Branch isolation: br-1 Front Desk cannot book for br-2 student
    await assert.rejects(
      () =>
        testBookingService.createTestBooking(
          {
            candidateType: "INTERNAL",
            studentId: "stu-br2",
            testType: "IELTS",
            testDate: "2027-01-25",
            feeAmount: 31500,
          },
          USERS.FRONT_DESK
        ),
      (err) => err.statusCode === 403 && err.code === "FORBIDDEN"
    );

    // Rejects paidAmount > feeAmount
    await assert.rejects(
      () =>
        testBookingService.createTestBooking(
          {
            candidateType: "EXTERNAL",
            candidateName: "Bad Fee",
            candidatePhone: "9800001111",
            testType: "IELTS",
            testDate: "2027-01-25",
            feeAmount: 25000,
            paidAmount: 30000,
          },
          USERS.SUPER_ADMIN
        ),
      (err) => err.statusCode === 400 && err.code === "VALIDATION_ERROR"
    );

    // Super Admin write without explicit branchId defaults to Super Admin's branchId so Front Desk can view it
    const saBooking = await testBookingService.createTestBooking(
      {
        candidateType: "EXTERNAL",
        candidateName: "Admin Walkin",
        candidatePhone: "9800003333",
        testType: "PTE",
        testDate: "2027-01-22",
        feeAmount: 29000,
        paidAmount: 0,
      },
      USERS.SUPER_ADMIN
    );
    assert.equal(saBooking.branchId, USERS.SUPER_ADMIN.branchId);

    // Cancelled booking excluded from financial totals in summary
    createdRows.push({
      id: "tb-cancelled",
      branchId: "br-1",
      candidateType: "EXTERNAL",
      candidateName: "Cancelled Candidate",
      candidatePhone: "9800002222",
      testType: "IELTS",
      testDate: new Date("2027-01-10"),
      feeAmount: 31500,
      paidAmount: 31500,
      status: "CANCELLED",
    });

    const listRes = await testBookingService.listTestBookings({}, USERS.SUPER_ADMIN);
    assert.equal(listRes.summary.totalBookings, 4);
    assert.equal(listRes.summary.ieltsCount, 2);
    assert.equal(listRes.summary.pteCount, 2);
    assert.equal(listRes.summary.unpaidByStudentCount, 2);
    assert.equal(listRes.summary.pendingCenterPaymentCount, 2);
    assert.equal(listRes.summary.totalFeeAmount, 31500 + 28750 + 29000);
    assert.equal(listRes.summary.totalPaidAmount, 20000 + 28750);
    assert.equal(listRes.summary.totalDueAmount, 11500 + 29000);

    // Verify prisma.payment was NEVER touched
    assert.equal(paymentCallCount, 0);
    assert.equal(auditCount, 3);

    // Service-level RBAC check for disallowed roles
    for (const role of ["COUNSELOR", "TEACHER", "STUDENT", "REFERRAL_AGENT"]) {
      await assert.rejects(
        () => testBookingService.listTestBookings({}, USERS[role]),
        (err) => err.statusCode === 403 && err.code === "FORBIDDEN"
      );
    }
  } finally {
    modelMethodOverrides.clear();
  }
});

test("pettyCashService: backdated entries, runningBalance excludes voided, atomic bulkImport, mandatory voidReason, no hard deletes, strict RBAC", async () => {
  const store = [];
  let seq = 0;

  modelMethodOverrides.set("pettyCashEntry.create", async ({ data }) => {
    seq += 1;
    const rec = {
      id: `pc-${seq}`,
      ...data,
      isVoided: false,
      voidReason: null,
      voidedAt: null,
      voidedById: null,
      createdAt: new Date(Date.now() + seq * 1000),
    };
    store.push(rec);
    return rec;
  });
  modelMethodOverrides.set("pettyCashEntry.findMany", async ({ where } = {}) => {
    let rows = [...store];
    if (where?.branchId) rows = rows.filter((r) => r.branchId === where.branchId);
    rows.sort((a, b) => new Date(a.entryDate) - new Date(b.entryDate) || a.createdAt - b.createdAt);
    return rows;
  });
  modelMethodOverrides.set("pettyCashEntry.findUnique", async ({ where }) => {
    return store.find((r) => r.id === where.id) || null;
  });
  modelMethodOverrides.set("pettyCashEntry.update", async ({ where, data }) => {
    const idx = store.findIndex((r) => r.id === where.id);
    if (idx === -1) return null;
    store[idx] = { ...store[idx], ...data };
    return store[idx];
  });
  modelMethodOverrides.set("auditLog.create", async () => ({ id: "aud-pc" }));

  try {
    // 1. Backdated entries (Super Admin write without explicit branchId defaults to branchId so Front Desk sees it)
    const saOpening = await pettyCashService.createPettyCashEntry(
      {
        type: "CASH_IN",
        amount: 10000,
        category: "Opening Balance",
        description: "Historical opening cash",
        entryDate: "2026-11-01",
      },
      USERS.SUPER_ADMIN
    );
    assert.equal(saOpening.branchId, USERS.SUPER_ADMIN.branchId);
    const outEntry = await pettyCashService.createPettyCashEntry(
      {
        type: "CASH_OUT",
        amount: 2500,
        category: "Stationery",
        description: "Printer paper and toner",
        entryDate: "2026-11-02",
      },
      USERS.FRONT_DESK
    );

    // 2. Atomic bulk import: invalid row rejects entire batch without inserting anything
    const countBeforeBadImport = store.length;
    await assert.rejects(
      () =>
        pettyCashService.bulkImportPettyCash(
          [
            { type: "CASH_IN", amount: 500, category: "Misc", description: "Good row", entryDate: "2026-11-03" },
            { type: "INVALID", amount: -10, category: "Misc", description: "Bad row", entryDate: "2026-11-04" },
          ],
          USERS.FRONT_DESK
        ),
      (err) => err.statusCode === 400 && /Row 2/.test(err.message)
    );
    assert.equal(store.length, countBeforeBadImport);

    // 3. Valid bulk import inserts all rows
    const bulkRes = await pettyCashService.bulkImportPettyCash(
      [
        { type: "CASH_IN", amount: 3000, category: "Refund", description: "Courier refund", entryDate: "2026-11-03" },
        { type: "CASH_OUT", amount: 1500, category: "Refreshments", description: "Tea & snacks", entryDate: "2026-11-04" },
      ],
      USERS.FRONT_DESK
    );
    assert.equal(bulkRes.importedCount, 2);
    assert.equal(store.length, 4);

    // 4. Voiding requires mandatory reason
    await assert.rejects(
      () => pettyCashService.voidPettyCashEntry(outEntry.id, { voidReason: "   " }, USERS.FRONT_DESK),
      (err) => err.statusCode === 400 && err.code === "MISSING_VOID_REASON"
    );

    // Void outEntry (2500) -> net balance becomes 10000 + 3000 - 1500 = 11500
    const voided = await pettyCashService.voidPettyCashEntry(
      outEntry.id,
      { voidReason: "Entered wrong amount" },
      USERS.FRONT_DESK
    );
    assert.equal(voided.isVoided, true);
    assert.equal(voided.voidReason, "Entered wrong amount");
    assert.ok(voided.voidedAt instanceof Date);
    assert.equal(voided.voidedById, USERS.FRONT_DESK.id);

    // Double-void blocked
    await assert.rejects(
      () => pettyCashService.voidPettyCashEntry(outEntry.id, { voidReason: "Again" }, USERS.FRONT_DESK),
      (err) => err.statusCode === 400 && err.code === "ALREADY_VOIDED"
    );

    // 5. List verifies chronological running balance excludes voided row and returns newest first
    const listed = await pettyCashService.listPettyCash({}, USERS.FRONT_DESK);
    assert.equal(listed.summary.totalCashIn, 13000);
    assert.equal(listed.summary.totalCashOut, 1500);
    assert.equal(listed.summary.netBalance, 11500);
    assert.equal(listed.summary.activeCount, 3);
    assert.equal(listed.summary.voidedCount, 1);

    // Newest entry first (2026-11-04 -> 11500)
    assert.equal(listed.entries[0].description, "Tea & snacks");
    assert.equal(listed.entries[0].runningBalance, 11500);
    const voidedRow = listed.entries.find((e) => e.id === outEntry.id);
    assert.equal(voidedRow.runningBalance, 10000);

    // 6. Strict RBAC: Counselor, Teacher, Student, Referral Agent all get 403
    for (const role of ["COUNSELOR", "TEACHER", "STUDENT", "REFERRAL_AGENT"]) {
      await assert.rejects(
        () => pettyCashService.listPettyCash({}, USERS[role]),
        (err) => err.statusCode === 403
      );
      await assert.rejects(
        () =>
          pettyCashService.createPettyCashEntry(
            { type: "CASH_IN", amount: 100, category: "Misc", description: "Nope" },
            USERS[role]
          ),
        (err) => err.statusCode === 403
      );
    }

    // 7. No hard-delete route exists on petty-cash router
    const hasDeleteRoute = pettyCashRoutes.stack.some(
      (layer) => layer.route && layer.route.methods?.delete
    );
    assert.equal(hasDeleteRoute, false);
  } finally {
    modelMethodOverrides.clear();
  }
});

test("HTTP RBAC loopback: /api/test-bookings and /api/petty-cash allow Admin & Front Desk, return 403 for all other roles", async () => {
  modelMethodOverrides.set("user.findUnique", async ({ where }) => {
    const found = Object.values(USERS).find((u) => u.id === where.id);
    return found ? { id: found.id, role: found.role, status: found.status, branchId: found.branchId } : null;
  });
  modelMethodOverrides.set("testBooking.findMany", async () => []);
  modelMethodOverrides.set("pettyCashEntry.findMany", async () => []);

  const { server, baseUrl } = await startTestServer();
  try {
    // Unauthenticated rejected with 401
    const unauth = await httpRequest(baseUrl, "GET", "/api/petty-cash");
    assert.equal(unauth.status, 401);

    for (const role of ["SUPER_ADMIN", "BRANCH_ADMIN", "FRONT_DESK"]) {
      const token = signAccessToken({ userId: USERS[role].id, role });
      const tb = await httpRequest(baseUrl, "GET", "/api/test-bookings", { token });
      const pc = await httpRequest(baseUrl, "GET", "/api/petty-cash", { token });
      assert.equal(tb.status, 200, `${role} should access /api/test-bookings`);
      assert.equal(pc.status, 200, `${role} should access /api/petty-cash`);
    }

    for (const role of ["COUNSELOR", "TEACHER", "STUDENT", "REFERRAL_AGENT"]) {
      const token = signAccessToken({ userId: USERS[role].id, role });
      const tb = await httpRequest(baseUrl, "GET", "/api/test-bookings", { token });
      const pc = await httpRequest(baseUrl, "GET", "/api/petty-cash", { token });
      assert.equal(tb.status, 403, `${role} must receive 403 on /api/test-bookings`);
      assert.equal(pc.status, 403, `${role} must receive 403 on /api/petty-cash`);
    }

    // No DELETE endpoint on petty cash
    const fdToken = signAccessToken({ userId: USERS.FRONT_DESK.id, role: "FRONT_DESK" });
    const delRes = await httpRequest(baseUrl, "DELETE", "/api/petty-cash/pc-1", { token: fdToken });
    assert.equal(delRes.status, 404);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    modelMethodOverrides.clear();
  }
});

test("pettyCashExcelService: parses sample .xlsx, dual-column accounting sheets, single-amount sheets, and flags invalid rows", () => {
  // 1. Sample template round-trips cleanly
  const sampleBuf = pettyCashExcelService.buildSamplePettyCashWorkbook();
  assert.ok(Buffer.isBuffer(sampleBuf) && sampleBuf.length > 100);
  const parsedSample = pettyCashExcelService.parsePettyCashWorkbook(sampleBuf);
  assert.equal(parsedSample.sheetName, "Petty Cash");
  assert.equal(parsedSample.validCount, 3);
  assert.equal(parsedSample.invalidCount, 0);
  assert.equal(parsedSample.rows[0].entry.type, "CASH_IN");
  assert.equal(parsedSample.rows[0].entry.amount, 25000);
  assert.equal(parsedSample.rows[1].entry.type, "CASH_OUT");
  assert.equal(parsedSample.rows[1].entry.amount, 1250);

  // 2. Dual-column accounting Excel with Receipt No. column (must NOT collide with Cash In!), title row, currency symbols, zero-amount row, dual In+Out auto-split, and summary row
  const wbDual = XLSX.utils.book_new();
  const wsDual = XLSX.utils.aoa_to_sheet([
    ["Dream Sky Petty Cash Ledger"],
    ["Date", "Receipt No.", "Particulars", "Category", "Cash In", "Cash Out", "Balance"],
    ["01/12/2026", "101", "Office cash float", "Opening Balance", "NPR 10,000", "", 10000],
    ["02/12/2026", "102", "Courier fee", "Misc", "", "Rs. 450", 9550],
    ["03/12/2026", "103", "Zero row note", "Misc", 0, 0, 9550],
    ["04/12/2026", "104", "Cash received & paid same day", "Misc", 1000, 200, 10350],
    ["", "", "Total", "", 11000, 650, 10350],
  ]);
  XLSX.utils.book_append_sheet(wbDual, wsDual, "Dec 2026");
  const dualRes = pettyCashExcelService.parsePettyCashWorkbook(XLSX.write(wbDual, { type: "buffer", bookType: "xlsx" }));
  assert.equal(dualRes.validCount, 4); // row 1 (in), row 2 (out), row 4 split into (in + out); zero row & Total skipped
  assert.equal(dualRes.invalidCount, 0);
  assert.equal(dualRes.rows[0].entry.entryDate, "2026-12-01");
  assert.equal(dualRes.rows[0].entry.amount, 10000);
  assert.equal(dualRes.rows[0].entry.referenceNo, "101");
  assert.equal(dualRes.rows[1].entry.type, "CASH_OUT");
  assert.equal(dualRes.rows[1].entry.amount, 450);
  assert.equal(dualRes.rows[1].entry.referenceNo, "102");
  assert.equal(dualRes.rows[2].entry.type, "CASH_IN");
  assert.equal(dualRes.rows[2].entry.amount, 1000);
  assert.equal(dualRes.rows[3].entry.type, "CASH_OUT");
  assert.equal(dualRes.rows[3].entry.amount, 200);

  // 3. Single-amount Excel format
  const wbSingle = XLSX.utils.book_new();
  const wsSingle = XLSX.utils.aoa_to_sheet([
    ["Date", "Type", "Category", "Description", "Amount", "Ref"],
    ["2026-12-05", "IN", "Refund", "Deposit refund", 2500, "R-1"],
    ["2026-12-06", "EXPENSE", "Stationery", "Markers", 300, "R-2"],
  ]);
  XLSX.utils.book_append_sheet(wbSingle, wsSingle, "Sheet1");
  const singleRes = pettyCashExcelService.parsePettyCashWorkbook(XLSX.write(wbSingle, { type: "buffer", bookType: "xlsx" }));
  assert.equal(singleRes.validCount, 2);
  assert.equal(singleRes.invalidCount, 0);
  assert.equal(singleRes.rows[0].entry.type, "CASH_IN");
  assert.equal(singleRes.rows[1].entry.type, "CASH_OUT");
});

test("pettyCashExcelService + pettyCashService: reconciles Receipts (NPR) vs Expenses (NPR) into negative net balance (-3000) and period filter", async () => {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([
    ["Petty Cash Book (Daily Expense Ledger)"],
    ["S.N.", "Date", "Particulars", "Category", "Bill / Receipt No.", "Receipts (NPR)", "Expenses (NPR)", "Balance (NPR)", "Remarks"],
    [1, "21-Sep-2026", "Opening petty cash received", "Receipt", "", 10000, "", 10000, "Cash received"],
    [2, "25-Sep-2026", "Office supplies", "Office Supplies", "235", "", 14000, -4000, "Bill available"],
    [3, "02-Oct-2026", "Replenishment received", "Receipt", "", 16000, "", 12000, "Cash received"],
    [4, "13-Oct-2026", "Staff lunch & utilities", "Food", "587", "", 15000, -3000, "Bill available"],
    ["", "", "TOTAL", "", "", 26000, 29000, -3000, ""],
    ["Legend:", "Green rows = cash received", "", "", "", "", "", "", ""],
  ]);
  XLSX.utils.book_append_sheet(wb, ws, "Ledger");

  const parsed = pettyCashExcelService.parsePettyCashWorkbook(XLSX.write(wb, { type: "buffer", bookType: "xlsx" }));
  assert.equal(parsed.detectedColumns.cashIn, "Receipts (NPR)");
  assert.equal(parsed.detectedColumns.cashOut, "Expenses (NPR)");
  assert.equal(parsed.detectedColumns.ref, "Bill / Receipt No.");
  assert.equal(parsed.validCount, 4);
  assert.equal(parsed.invalidCount, 0);

  const validEntries = parsed.rows.filter((r) => r.valid).map((r) => r.entry);
  assert.deepEqual(
    validEntries.map((e) => ({ date: e.entryDate, type: e.type, amount: e.amount })),
    [
      { date: "2026-09-21", type: "CASH_IN", amount: 10000 },
      { date: "2026-09-25", type: "CASH_OUT", amount: 14000 },
      { date: "2026-10-02", type: "CASH_IN", amount: 16000 },
      { date: "2026-10-13", type: "CASH_OUT", amount: 15000 },
    ]
  );

  // Import into mocked DB and verify summary + negative net balance + period filter
  const stored = [];
  let seq = 1;
  modelMethodOverrides.set("pettyCashEntry.create", async ({ data }) => {
    const rec = {
      id: `pc-neg-${seq++}`,
      ...data,
      isVoided: false,
      voidReason: null,
      voidedAt: null,
      voidedById: null,
      createdAt: new Date(Date.now() + seq),
    };
    stored.push(rec);
    return rec;
  });
  modelMethodOverrides.set("pettyCashEntry.findMany", async ({ where } = {}) =>
    stored.filter((r) => {
      if (where?.branchId && r.branchId !== where.branchId) return false;
      if (where?.entryDate?.gte && new Date(r.entryDate) < where.entryDate.gte) return false;
      if (where?.entryDate?.lte && new Date(r.entryDate) > where.entryDate.lte) return false;
      return true;
    })
  );
  modelMethodOverrides.set("auditLog.create", async () => ({ id: "aud-neg" }));

  try {
    const imported = await pettyCashService.bulkImportPettyCash(validEntries, USERS.FRONT_DESK);
    assert.equal(imported.importedCount, 4);

    // All-time summary: 26,000 in - 29,000 out = -3,000 deficit
    const all = await pettyCashService.listPettyCash({}, USERS.FRONT_DESK);
    assert.equal(all.summary.totalCashIn, 26000);
    assert.equal(all.summary.totalCashOut, 29000);
    assert.equal(all.summary.netBalance, -3000);
    assert.equal(all.entries[0].runningBalance, -3000);

    // September period filter: 10,000 in - 14,000 out = -4,000
    const sep = await pettyCashService.listPettyCash(
      { from: "2026-09-01", to: "2026-09-30T23:59:59.999Z" },
      USERS.FRONT_DESK
    );
    assert.equal(sep.summary.totalCashIn, 10000);
    assert.equal(sep.summary.totalCashOut, 14000);
    assert.equal(sep.summary.netBalance, -4000);

    // October period filter: 16,000 in - 15,000 out = +1,000
    const oct = await pettyCashService.listPettyCash(
      { from: "2026-10-01", to: "2026-10-31T23:59:59.999Z" },
      USERS.FRONT_DESK
    );
    assert.equal(oct.summary.totalCashIn, 16000);
    assert.equal(oct.summary.totalCashOut, 15000);
    assert.equal(oct.summary.netBalance, 1000);
  } finally {
    modelMethodOverrides.clear();
  }
});
