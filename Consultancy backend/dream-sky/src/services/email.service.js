const nodemailer = require("nodemailer");

const getEmailFrom = () =>
    process.env.EMAIL_FROM || (process.env.SMTP_USER ? `"DreamSky Education Consultancy" <${process.env.SMTP_USER}>` : "");

let transporterInstance = null;

const getTransporter = () => {
    if (!transporterInstance) {
        const host = process.env.SMTP_HOST;
        const port = Number(process.env.SMTP_PORT || 587);
        const user = process.env.SMTP_USER;
        const pass = process.env.SMTP_PASS;
        transporterInstance = nodemailer.createTransport({
            host,
            port,
            secure: port === 465,
            auth: user && pass ? { user, pass } : undefined,
            connectionTimeout: Number(process.env.SMTP_CONNECTION_TIMEOUT || 5000),
            greetingTimeout: Number(process.env.SMTP_GREETING_TIMEOUT || 5000),
            socketTimeout: Number(process.env.SMTP_SOCKET_TIMEOUT || 10000),
        });
    }
    return transporterInstance;
};

const isConfigured = () => Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);

const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

const isValidEmail = (email) => {
    if (!email || typeof email !== "string") return false;
    const trimmed = email.trim().toLowerCase();
    if (!EMAIL_REGEX.test(trimmed)) return false;
    if (
        trimmed.includes("@no-email") ||
        trimmed.endsWith(".internal") ||
        trimmed.endsWith("@example.com") ||
        trimmed.endsWith("@test.com") ||
        trimmed.endsWith("@placeholder.com")
    ) {
        return false;
    }
    return true;
};

const sendMail = async ({ to, subject, text, html }) => {
    // 1. Fail closed if email sending is explicitly disabled via ENABLE_EMAIL="false"
    if (String(process.env.ENABLE_EMAIL || "").trim().toLowerCase() === "false") {
        console.warn(`[email] Email sending disabled (ENABLE_EMAIL === "false") — suppressing email to "${to}".`);
        return { skipped: true, reason: "EMAIL_DISABLED" };
    }

    // 2. Fail closed in test environment (NODE_ENV="test")
    if (String(process.env.NODE_ENV || "").trim().toLowerCase() === "test") {
        console.warn(`[email] Test environment active (NODE_ENV === "test") — suppressing email to "${to}".`);
        return { skipped: true, reason: "TEST_ENVIRONMENT" };
    }

    // 3. Recipient format validation & domain suppression (@example.com, @test.com)
    const recipient = typeof to === "string" ? to.trim() : "";
    if (!isValidEmail(recipient)) {
        console.warn(`[email] Invalid or placeholder recipient email "${to}" — skipping email.`);
        return { skipped: true, reason: "INVALID_EMAIL_FORMAT" };
    }

    // 4. Verify SMTP configuration
    if (!isConfigured()) {
        console.warn(`[email] SMTP not configured — skipping email to ${recipient}`);
        return { skipped: true, reason: "SMTP_NOT_CONFIGURED" };
    }

    // 5. Lazy-initialize transport and dispatch email
    try {
        const transporter = getTransporter();
        const info = await transporter.sendMail({ from: getEmailFrom(), to: recipient, subject, text, html });
        console.log(`[email] sent "${subject}" to ${recipient} (messageId: ${info.messageId})`);
        return info;
    } catch (err) {
        console.error(`[email] Failed to send "${subject}" to ${recipient}:`, err.message);
        const isTimeout = Boolean(
            err.code === "ETIMEDOUT" ||
            err.code === "ESOCKETTIMEDOUT" ||
            err.code === "ECONNRESET" ||
            err.message?.toLowerCase().includes("timeout")
        );
        return {
            error: err.message,
            isTimeout,
            code: err.code || (isTimeout ? "ETIMEDOUT" : "ESENDMAIL"),
        };
    }
};

const welcomeHtml = (studentName, email, tempPassword) => `
<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;border:1px solid #e5e7eb;border-radius:12px;overflow:hidden">
  <div style="background:#7c3aed;padding:20px 28px">
    <h2 style="color:#ffffff;margin:0;font-size:20px">DreamSky Education Consultancy</h2>
  </div>
  <div style="padding:28px">
    <p style="font-size:15px;color:#111827">Hi <strong>${studentName}</strong>,</p>
    <p style="font-size:15px;color:#374151;line-height:1.6">
      Welcome to DreamSky Education Consultancy! Your student portal account has been created.
      Use the credentials below to sign in and track your applications, visa status, documents and more.
    </p>
    <table style="width:100%;border-collapse:collapse;margin:20px 0;font-size:14px">
      <tr>
        <td style="padding:10px 14px;background:#f9fafb;border:1px solid #e5e7eb;color:#6b7280">Portal email</td>
        <td style="padding:10px 14px;border:1px solid #e5e7eb;font-weight:600">${email}</td>
      </tr>
      <tr>
        <td style="padding:10px 14px;background:#f9fafb;border:1px solid #e5e7eb;color:#6b7280">Temporary password</td>
        <td style="padding:10px 14px;border:1px solid #e5e7eb;font-weight:600">${tempPassword}</td>
      </tr>
    </table>
    <p style="font-size:14px;color:#6b7280;line-height:1.5">
      For security, you will be asked to set a new password on your first login.
    </p>
    <p style="font-size:13px;color:#9ca3af;margin-top:24px">
      If you did not expect this email, you can safely ignore it.
    </p>
  </div>
</div>`;

const sendWelcomeStudentEmail = ({ to, studentName, tempPassword }) => {
    const subject = "Welcome to DreamSky — Your Student Portal Access";
    const text = `Hi ${studentName},\n\nWelcome to DreamSky Education Consultancy! Your student portal account has been created.\n\nPortal email: ${to}\nTemporary password: ${tempPassword}\n\nYou will be asked to set a new password on your first login.\n\nDreamSky Education Consultancy`;
    return sendMail({ to, subject, text, html: welcomeHtml(studentName, to, tempPassword) });
};

const staffInvitationHtml = (staffName, email, role, tempPassword) => `
<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;border:1px solid #e5e7eb;border-radius:12px;overflow:hidden">
  <div style="background:#2563eb;padding:20px 28px">
    <h2 style="color:#ffffff;margin:0;font-size:20px">DreamSky Staff Invitation</h2>
  </div>
  <div style="padding:28px">
    <p style="font-size:15px;color:#111827">Hello <strong>${staffName}</strong>,</p>
    <p style="font-size:15px;color:#374151;line-height:1.6">
      You have been invited to join the DreamSky Education Consultancy team as <strong>${role.replace(/_/g, " ")}</strong>.
      Below are your temporary credentials to access the CRM portal.
    </p>
    <table style="width:100%;border-collapse:collapse;margin:20px 0;font-size:14px">
      <tr>
        <td style="padding:10px 14px;background:#f9fafb;border:1px solid #e5e7eb;color:#6b7280">Login Email</td>
        <td style="padding:10px 14px;border:1px solid #e5e7eb;font-weight:600">${email}</td>
      </tr>
      <tr>
        <td style="padding:10px 14px;background:#f9fafb;border:1px solid #e5e7eb;color:#6b7280">Temporary Password</td>
        <td style="padding:10px 14px;border:1px solid #e5e7eb;font-weight:600">${tempPassword}</td>
      </tr>
      <tr>
        <td style="padding:10px 14px;background:#f9fafb;border:1px solid #e5e7eb;color:#6b7280">Assigned Role</td>
        <td style="padding:10px 14px;border:1px solid #e5e7eb;font-weight:600">${role}</td>
      </tr>
    </table>
    <p style="font-size:14px;color:#6b7280;line-height:1.5">
      Please sign in to your dashboard and change your password immediately.
    </p>
  </div>
</div>`;

const sendStaffInvitationEmail = ({ to, staffName, role, tempPassword }) => {
    const subject = "Invitation to Join DreamSky Education Consultancy CRM";
    const text = `Hello ${staffName},\n\nYou have been invited to join DreamSky as ${role}.\n\nLogin Email: ${to}\nTemporary Password: ${tempPassword}\n\nPlease sign in and update your password.\n\nDreamSky Team`;
    return sendMail({ to, subject, text, html: staffInvitationHtml(staffName, to, role, tempPassword) });
};

const sendEventNotificationEmail = ({ to, recipientName, eventTitle, datetime, location, description }) => {
    const subject = `Event Announcement: ${eventTitle}`;
    const text = `Hi ${recipientName},\n\nYou are invited to the upcoming event: ${eventTitle}\n\nDate & Time: ${datetime}\nLocation: ${location || "TBD"}\nDetails: ${description || ""}\n\nDreamSky Team`;
    const html = `
<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;border:1px solid #e5e7eb;border-radius:12px;overflow:hidden">
  <div style="background:#dc2626;padding:20px 28px">
    <h2 style="color:#ffffff;margin:0;font-size:20px">DreamSky Event Announcement</h2>
  </div>
  <div style="padding:28px">
    <p style="font-size:15px;color:#111827">Hi <strong>${recipientName}</strong>,</p>
    <p style="font-size:15px;color:#374151;line-height:1.6">
      You are invited to an upcoming event hosted by DreamSky Education Consultancy:
    </p>
    <div style="background:#f9fafb;border:1px solid #e5e7eb;border-radius:8px;padding:16px;margin:16px 0">
      <h3 style="margin:0 0 8px 0;color:#111827">${eventTitle}</h3>
      <p style="margin:4px 0;font-size:14px;color:#4b5563"><strong>Date & Time:</strong> ${datetime}</p>
      <p style="margin:4px 0;font-size:14px;color:#4b5563"><strong>Location:</strong> ${location || "Online / TBD"}</p>
      ${description ? `<p style="margin:8px 0 0 0;font-size:14px;color:#6b7280">${description}</p>` : ""}
    </div>
  </div>
</div>`;
    return sendMail({ to, subject, text, html });
};

const sendFeeDueEmail = ({ to, studentName, feeCategory, dueAmount, currency = "NPR", dueDate, notes }) => {
    const subject = `Fee Payment Reminder Notice — ${feeCategory} Due (${currency} ${dueAmount.toLocaleString()})`;
    const text = `Hi ${studentName},\n\nThis is a friendly reminder from DreamSky Education Consultancy regarding your pending ${feeCategory}.\n\nFee Category: ${feeCategory}\nDue Amount: ${currency} ${dueAmount}\nDue Date: ${dueDate || 'Immediate'}\n${notes ? `Notes: ${notes}\n` : ''}\nPlease clear your due balance at the front desk or via online bank transfer at your earliest convenience.\n\nThank you,\nFront Desk Team\nDreamSky Education Consultancy`;
    const html = `
<div style="font-family:Arial,Helvetica,sans-serif;max-width:580px;margin:0 auto;border:1px solid #e5e7eb;border-radius:12px;overflow:hidden">
  <div style="background:#d97706;padding:22px 28px">
    <h2 style="color:#ffffff;margin:0;font-size:20px">DreamSky Education Consultancy</h2>
    <p style="color:#fef3c7;margin:4px 0 0 0;font-size:13px font-weight:500">Official Fee Due Reminder</p>
  </div>
  <div style="padding:28px">
    <p style="font-size:15px;color:#111827">Dear <strong>${studentName}</strong>,</p>
    <p style="font-size:14px;color:#374151;line-height:1.6">
      This is an official notice regarding an outstanding fee balance associated with your account.
    </p>
    <table style="width:100%;border-collapse:collapse;margin:20px 0;font-size:14px">
      <tr style="background:#f9fafb">
        <td style="padding:10px 14px;border:1px solid #e5e7eb;color:#6b7280">Fee Description</td>
        <td style="padding:10px 14px;border:1px solid #e5e7eb;font-weight:600;color:#111827">${feeCategory}</td>
      </tr>
      <tr>
        <td style="padding:10px 14px;border:1px solid #e5e7eb;color:#6b7280">Outstanding Balance</td>
        <td style="padding:10px 14px;border:1px solid #e5e7eb;font-weight:700;color:#dc2626">${currency} ${dueAmount.toLocaleString()}</td>
      </tr>
      <tr style="background:#f9fafb">
        <td style="padding:10px 14px;border:1px solid #e5e7eb;color:#6b7280">Payment Due Date</td>
        <td style="padding:10px 14px;border:1px solid #e5e7eb;font-weight:600;color:#111827">${dueDate || 'Immediate'}</td>
      </tr>
    </table>
    ${notes ? `<p style="font-size:13px;color:#4b5563;background:#fffbeb;padding:12px;border-left:4px solid #f59e0b;border-radius:4px"><strong>Note from Front Desk:</strong> ${notes}</p>` : ''}
    <p style="font-size:14px;color:#374151;line-height:1.5">
      Kindly visit our Front Desk or process an online transfer to settle your due fee promptly.
    </p>
    <p style="font-size:13px;color:#9ca3af;margin-top:24px;border-top:1px dashed #e5e7eb;padding-top:12px">
      If you have already completed this payment, please disregard this automated notification or submit your receipt copy to the front desk officer.
    </p>
  </div>
</div>`;
    return sendMail({ to, subject, text, html });
};

const sendNotificationEmail = ({ to, subject, body }) =>
    sendMail({
        to,
        subject,
        text: body,
        html: `<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;padding:20px;border:1px solid #e5e7eb;border-radius:12px"><p style="color:#374151;font-size:15px;line-height:1.6">${body.replace(/\n/g, "<br/>")}</p></div>`,
    });

const sendStaffTaskReminderEmail = ({
    to,
    staffName,
    roleLabel = "Staff Member",
    slotLabel = "Daily Check",
    dateStr = "",
    pendingSummary = [],
    highlights = [],
    crmUrl = process.env.FRONTEND_URL || "https://dreamskyeducation.com",
}) => {
    const summaryList = Array.isArray(pendingSummary) ? pendingSummary : [];
    const highlightList = Array.isArray(highlights) ? highlights : [];
    const headerTitle = `Action Needed: Pending CRM Work (${slotLabel} · ${dateStr || "Today"})`;
    const subject = `DreamSky CRM Reminder (${slotLabel}) — Pending Tasks Waiting`;

    const summaryText = summaryList.map((s) => `- ${s.label}: ${s.value}`).join("\n");
    const highlightsText = highlightList.length > 0
        ? `\nTop items needing your attention:\n${highlightList.map((h, i) => `${i + 1}. ${h}`).join("\n")}\n`
        : "";
    const text = `Hi ${staffName} (${roleLabel}),\n\nYou have pending items waiting in your DreamSky CRM dashboard with no activity logged yet today (${dateStr || "today"}).\n\nSummary:\n${summaryText}${highlightsText}\nOpen DreamSky CRM to take action: ${crmUrl}\n\nDreamSky Education Consultancy`;

    const summaryRowsHtml = summaryList
        .map(
            (s, idx) => `
      <tr style="background:${idx % 2 === 0 ? "#f9fafb" : "#ffffff"}">
        <td style="padding:10px 14px;border:1px solid #e5e7eb;color:#4b5563;font-size:13px">${s.label}</td>
        <td style="padding:10px 14px;border:1px solid #e5e7eb;color:#111827;font-weight:700;font-size:14px;text-align:right">${s.value}</td>
      </tr>`
        )
        .join("");

    const highlightsHtml = highlightList.length > 0
        ? `<div style="margin:18px 0">
            <p style="margin:0 0 8px 0;font-size:13px;font-weight:700;color:#111827">Priority items in your dashboard:</p>
            <ul style="margin:0;padding-left:18px;color:#374151;font-size:13px;line-height:1.6">
              ${highlightList.map((h) => `<li>${h}</li>`).join("")}
            </ul>
          </div>`
        : "";

    const html = `
<div style="font-family:Arial,Helvetica,sans-serif;max-width:580px;margin:0 auto;border:1px solid #e5e7eb;border-radius:12px;overflow:hidden">
  <div style="background:#1d4ed8;padding:20px 26px">
    <h2 style="color:#ffffff;margin:0;font-size:18px">DreamSky Education Consultancy</h2>
    <p style="color:#dbeafe;margin:4px 0 0 0;font-size:12px">${headerTitle}</p>
  </div>
  <div style="padding:24px 26px">
    <p style="font-size:15px;color:#111827;margin-top:0">Hello <strong>${staffName}</strong>,</p>
    <p style="font-size:14px;color:#374151;line-height:1.6">
      Our daily tracker noticed you haven't logged tasks in the CRM yet today as <strong>${roleLabel}</strong>, and you currently have pending items waiting in your dashboard:
    </p>
    <table style="width:100%;border-collapse:collapse;margin:16px 0">
      ${summaryRowsHtml}
    </table>
    ${highlightsHtml}
    <div style="margin:22px 0 8px 0">
      <a href="${crmUrl}" style="display:inline-block;background:#2563eb;color:#ffffff;text-decoration:none;padding:11px 20px;border-radius:8px;font-weight:600;font-size:14px">Open DreamSky CRM</a>
    </div>
    <p style="font-size:12px;color:#6b7280;margin-top:20px">
      Automated reminders pause automatically for the rest of the day once you log your CRM work.
    </p>
  </div>
</div>`;

    return sendMail({ to, subject, text, html });
};

const getEmailTransportConfig = () => ({
    connectionTimeout: Number(process.env.SMTP_CONNECTION_TIMEOUT || 5000),
    greetingTimeout: Number(process.env.SMTP_GREETING_TIMEOUT || 5000),
    socketTimeout: Number(process.env.SMTP_SOCKET_TIMEOUT || 10000),
});

module.exports = {
    sendMail,
    sendWelcomeStudentEmail,
    sendStaffInvitationEmail,
    sendEventNotificationEmail,
    sendNotificationEmail,
    sendStaffTaskReminderEmail,
    sendFeeDueEmail,
    isValidEmail,
    isConfigured,
    getTransporter,
    getEmailTransportConfig,
    _setTransporter: (t) => { transporterInstance = t; },
    _resetTransporter: () => { transporterInstance = null; },
};


