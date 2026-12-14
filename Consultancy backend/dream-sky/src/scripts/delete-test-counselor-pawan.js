require('dotenv').config({ override: false });
const prisma = require('../prisma');

/**
 * Idempotent script to permanently remove the test counselor user Pawan Rimal.
 * Safe to run on both local and production databases.
 */
async function deleteTestCounselorPawan() {
  const matches = await prisma.user.findMany({
    where: {
      role: 'COUNSELOR',
      OR: [
        { email: { equals: 'rimalpawan4@gmail.com', mode: 'insensitive' } },
        {
          AND: [
            { firstName: { equals: 'Pawan', mode: 'insensitive' } },
            { lastName: { equals: 'Rimal', mode: 'insensitive' } },
          ],
        },
      ],
    },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
      role: true,
    },
  });

  if (matches.length === 0) {
    return {
      action: 'NOT_FOUND',
      message: 'Test counselor Pawan Rimal not found (already deleted).',
    };
  }

  if (matches.length > 1) {
    throw new Error(
      `Expected at most 1 matching test counselor, found ${matches.length}: ${matches
        .map((m) => `${m.id} (${m.email})`)
        .join(', ')}`
    );
  }

  const u = matches[0];

  const counts = await prisma.$transaction(async (tx) => {
    const [taughtClasses, createdEvents] = await Promise.all([
      tx.class.count({ where: { teacherId: u.id } }),
      tx.event.count({ where: { createdById: u.id } }),
    ]);

    if (taughtClasses > 0 || createdEvents > 0) {
      throw new Error(
        `Refusing to delete user ${u.id} (${u.email}) because they own live classes (${taughtClasses}) or events (${createdEvents}).`
      );
    }

    const detachedStudents = await tx.student.updateMany({
      where: { assignedCounselorId: u.id },
      data: { assignedCounselorId: null },
    });
    const detachedVerifiedDocs = await tx.document.updateMany({
      where: { verifiedById: u.id },
      data: { verifiedById: null },
    });
    const detachedReviewedDocs = await tx.document.updateMany({
      where: { reviewedById: u.id },
      data: { reviewedById: null },
    });
    const detachedApprovedEvents = await tx.event.updateMany({
      where: { approvedById: u.id },
      data: { approvedById: null },
    });
    const detachedInquiries = await tx.publicInquiry.updateMany({
      where: { convertedById: u.id },
      data: { convertedById: null },
    });
    const detachedAttendance = await tx.attendanceRecord.updateMany({
      where: { markedById: u.id },
      data: { markedById: null },
    });

    const deletedRefreshTokens = await tx.refreshToken.deleteMany({ where: { userId: u.id } });
    const deletedNotifications = await tx.notification.deleteMany({ where: { recipientUserId: u.id } });
    const deletedAuditLogs = await tx.auditLog.deleteMany({
      where: { OR: [{ actorId: u.id }, { entityId: u.id }] },
    });
    const deletedCounselorProfiles = await tx.counselorProfile.deleteMany({ where: { userId: u.id } });
    const deletedTeacherProfiles = await tx.teacherProfile.deleteMany({ where: { userId: u.id } });
    const deletedReferralProfiles = await tx.referralAgentProfile.deleteMany({ where: { userId: u.id } });
    const deletedAppointments = await tx.appointment.deleteMany({ where: { counselorId: u.id } });
    const deletedCommunicationLogs = await tx.communicationLog.deleteMany({ where: { authorId: u.id } });
    const deletedStageHistory = await tx.pipelineStageHistory.deleteMany({ where: { changedById: u.id } });
    const deletedCommissions = await tx.commission.deleteMany({ where: { recipientId: u.id } });
    const deletedClassContent = await tx.classContent.deleteMany({ where: { createdById: u.id } });
    const deletedTemplates = await tx.notificationTemplate.deleteMany({ where: { createdById: u.id } });
    const deletedDocVersions = await tx.documentVersion.deleteMany({ where: { uploadedById: u.id } });
    const deletedUploadedDocs = await tx.document.deleteMany({ where: { uploadedById: u.id } });

    await tx.user.delete({ where: { id: u.id } });

    return {
      detached: {
        students: detachedStudents.count,
        verifiedDocs: detachedVerifiedDocs.count,
        reviewedDocs: detachedReviewedDocs.count,
        approvedEvents: detachedApprovedEvents.count,
        publicInquiries: detachedInquiries.count,
        attendanceRecords: detachedAttendance.count,
      },
      deleted: {
        refreshTokens: deletedRefreshTokens.count,
        notifications: deletedNotifications.count,
        auditLogs: deletedAuditLogs.count,
        counselorProfiles: deletedCounselorProfiles.count,
        teacherProfiles: deletedTeacherProfiles.count,
        referralAgentProfiles: deletedReferralProfiles.count,
        appointments: deletedAppointments.count,
        communicationLogs: deletedCommunicationLogs.count,
        stageHistory: deletedStageHistory.count,
        commissions: deletedCommissions.count,
        classContent: deletedClassContent.count,
        notificationTemplates: deletedTemplates.count,
        documentVersions: deletedDocVersions.count,
        uploadedDocuments: deletedUploadedDocs.count,
      },
    };
  });

  return {
    action: 'DELETED',
    user: u,
    counts,
  };
}

if (require.main === module) {
  deleteTestCounselorPawan()
    .then(async (result) => {
      console.log(JSON.stringify(result, null, 2));
      await prisma.$disconnect();
    })
    .catch(async (err) => {
      console.error('Failed to delete test counselor Pawan Rimal:', err);
      await prisma.$disconnect().catch(() => {});
      process.exit(1);
    });
}

module.exports = { deleteTestCounselorPawan };
