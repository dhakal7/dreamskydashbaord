/* eslint-disable no-console */
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env'), override: false });
const prisma = require('../prisma');

async function reconcileFeeData() {
  const report = {
    upasanaRai: { action: 'SKIP', reason: '' },
    roshanShahRelabel: { action: 'SKIP', reason: '' },
    duplicateRemovals: [],
    totals: {},
  };

  // 1. Add missing verified NPR 4,000 Class Fee for Upasana Rai (9843151440)
  let upasana = await prisma.student.findFirst({
    where: {
      isActive: true,
      OR: [
        { phone: { contains: '9843151440' } },
        {
          AND: [
            { firstName: { equals: 'Upasana', mode: 'insensitive' } },
            { lastName: { equals: 'Rai', mode: 'insensitive' } },
          ],
        },
      ],
    },
    include: {
      payments: { select: { id: true, feeType: true, totalAmount: true, status: true } },
    },
  });

  if (!upasana) {
    report.upasanaRai = { action: 'SKIP', reason: 'Student Upasana Rai not found' };
  } else if (upasana.payments.length > 0) {
    report.upasanaRai = {
      action: 'SKIP',
      reason: `Already has ${upasana.payments.length} payment record(s)`,
      studentId: upasana.id,
    };
  } else {
    const paymentDate = new Date('2026-07-08T06:00:00.000Z');
    const createdPayment = await prisma.$transaction(async (tx) => {
      const p = await tx.payment.create({
        data: {
          studentId: upasana.id,
          feeType: 'Class Fee',
          totalAmount: 4000,
          currency: 'NPR',
          status: 'COMPLETED',
          createdAt: paymentDate,
        },
      });
      await tx.transaction.create({
        data: {
          paymentId: p.id,
          amount: 4000,
          method: 'CASH',
          paidAt: paymentDate,
          notes: 'Initial fee payment (reconciled from EPT records)',
        },
      });
      return p;
    });
    report.upasanaRai = {
      action: 'INSERTED',
      studentId: upasana.id,
      paymentId: createdPayment.id,
      amount: 4000,
    };
  }

  // 2. Relabel Roshan Shah's NPR 36,000 record from "Class Fee" -> "IELTS Test Booking"
  const roshanMatches = await prisma.payment.findMany({
    where: {
      student: {
        isActive: true,
        OR: [
          { phone: { contains: '9818185661' } },
          {
            AND: [
              { firstName: { equals: 'Roshan', mode: 'insensitive' } },
              { lastName: { equals: 'Shah', mode: 'insensitive' } },
            ],
          },
        ],
      },
      totalAmount: 36000,
      feeType: 'Class Fee',
    },
    select: { id: true, studentId: true, feeType: true, totalAmount: true },
  });

  if (roshanMatches.length === 0) {
    report.roshanShahRelabel = {
      action: 'SKIP',
      reason: 'No NPR 36,000 "Class Fee" record pending relabel for Roshan Shah',
    };
  } else {
    const ids = roshanMatches.map((p) => p.id);
    await prisma.payment.updateMany({
      where: { id: { in: ids } },
      data: { feeType: 'IELTS Test Booking' },
    });
    report.roshanShahRelabel = {
      action: 'UPDATED',
      paymentIds: ids,
      newFeeType: 'IELTS Test Booking',
    };
  }

  // 3. Remove 1 extra duplicate NPR 2,500 COMPLETED row from 2026-09-10 for Sandesh Lama & Nima Lopchan
  const duplicateTargets = [
    { label: 'Sandesh Lama', phoneSuffix: '9865209195' },
    { label: 'Nima Lopchan', phoneSuffix: '9702776579' },
  ];
  const dayStart = new Date('2026-09-10T00:00:00.000Z');
  const dayEnd = new Date('2026-09-10T23:59:59.999Z');

  for (const target of duplicateTargets) {
    const matches = await prisma.payment.findMany({
      where: {
        student: {
          isActive: true,
          phone: { contains: target.phoneSuffix },
        },
        feeType: 'Class Fee',
        totalAmount: 2500,
        status: 'COMPLETED',
        createdAt: {
          gte: dayStart,
          lte: dayEnd,
        },
      },
      orderBy: { createdAt: 'asc' },
      select: { id: true, createdAt: true },
    });

    if (matches.length < 2) {
      report.duplicateRemovals.push({
        student: target.label,
        action: 'SKIP',
        reason: `Found ${matches.length} matching row(s) on 2026-09-10`,
      });
      continue;
    }

    const [kept, ...extras] = matches;
    const extraIds = extras.map((e) => e.id);
    await prisma.$transaction(async (tx) => {
      await tx.transaction.deleteMany({
        where: { paymentId: { in: extraIds } },
      });
      await tx.payment.deleteMany({
        where: { id: { in: extraIds } },
      });
    });

    report.duplicateRemovals.push({
      student: target.label,
      action: 'DELETED_DUPLICATES',
      keptPaymentId: kept.id,
      deletedPaymentIds: extraIds,
    });
  }

  // 4. Compute final totals
  const allPayments = await prisma.payment.findMany({
    include: { transactions: { select: { amount: true } } },
  });
  let totalFee = 0;
  let totalPaid = 0;
  let totalDue = 0;
  for (const p of allPayments) {
    const paid = (p.transactions || []).reduce((s, t) => s + (Number(t.amount) || 0), 0);
    const total = Number(p.totalAmount) || 0;
    totalFee += total;
    totalPaid += paid;
    totalDue += Math.max(0, total - paid);
  }
  const txCount = await prisma.transaction.count();
  report.totals = {
    payments: allPayments.length,
    transactions: txCount,
    totalFee,
    totalPaid,
    totalDue,
  };

  return report;
}

if (require.main === module) {
  reconcileFeeData()
    .then(async (report) => {
      console.log(JSON.stringify(report, null, 2));
      await prisma.$disconnect();
    })
    .catch(async (err) => {
      console.error('Fee reconciliation failed:', err);
      await prisma.$disconnect().catch(() => {});
      process.exit(1);
    });
}

module.exports = { reconcileFeeData };
