import nodemailer from 'nodemailer';

export function isSmtpConfigured() {
  return Boolean(
    process.env.SMTP_USER?.trim() &&
      process.env.SMTP_PASS?.trim(),
  );
}

function createTransporter() {
  const host = process.env.SMTP_HOST?.trim() || 'smtp.gmail.com';
  const port = Number(process.env.SMTP_PORT) || 587;
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS?.trim();

  return nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
  });
}

function buildOtpHtmlTemplate({ code, purpose, recipientEmail }) {
  const isRegister = purpose === 'register';
  const heading = isRegister
    ? 'Verify your email address'
    : 'Confirm your password update';
  const lead = isRegister
    ? 'Use the 4-digit verification code below to finish creating your TaskFlow account.'
    : 'Use the 4-digit verification code below to confirm updating your TaskFlow account password.';
  const digits = String(code).split('');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>TaskFlow Verification Code</title>
</head>
<body style="margin:0;padding:0;background-color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f8fafc;padding:36px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;background-color:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
          <tr>
            <td style="padding:24px 32px;border-bottom:1px solid #e2e8f0;background-color:#ffffff;">
              <table role="presentation" cellspacing="0" cellpadding="0">
                <tr>
                  <td style="width:30px;height:30px;background-color:#4f46e5;border-radius:7px;text-align:center;vertical-align:middle;color:#ffffff;font-weight:700;font-size:16px;">
                    ✓
                  </td>
                  <td style="padding-left:10px;">
                    <span style="font-size:18px;font-weight:700;color:#0f172a;letter-spacing:-0.02em;">TaskFlow</span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:32px;">
              <h1 style="margin:0 0 12px;font-size:21px;font-weight:700;color:#0f172a;line-height:1.3;">${heading}</h1>
              <p style="margin:0 0 24px;font-size:14.5px;line-height:1.6;color:#475569;">${lead}</p>
              <table role="presentation" cellspacing="0" cellpadding="0" style="margin:0 auto 24px;">
                <tr>
                  ${digits
                    .map(
                      (d) => `
                  <td style="padding:0 6px;">
                    <div style="width:52px;height:60px;line-height:60px;text-align:center;font-family:'Courier New',Courier,monospace;font-size:28px;font-weight:700;color:#4f46e5;background-color:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;">${d}</div>
                  </td>`,
                    )
                    .join('')}
                </tr>
              </table>
              <p style="margin:0 0 14px;font-size:13.5px;line-height:1.55;color:#475569;text-align:center;">
                This code expires in <strong style="color:#0f172a;">5 minutes</strong> and can only be used once.
              </p>
              <div style="margin-top:24px;padding-top:18px;border-top:1px solid #e2e8f0;font-size:12.5px;line-height:1.55;color:#64748b;">
                If you did not request this code for <strong>${recipientEmail}</strong>, you can safely ignore this email and your account will remain secure.
              </div>
            </td>
          </tr>
          <tr>
            <td style="padding:16px 32px;background-color:#f8fafc;border-top:1px solid #e2e8f0;font-size:12px;color:#64748b;text-align:center;">
              TaskFlow &middot; Plan Smarter. Work Better. Achieve More.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export async function sendOtpEmail({ to, code, purpose }) {
  if (!isSmtpConfigured()) {
    const err = new Error(
      'Email service is not configured. Please set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, and SMTP_FROM in your server .env file.',
    );
    err.code = 'SMTP_NOT_CONFIGURED';
    throw err;
  }

  const transporter = createTransporter();
  const isRegister = purpose === 'register';
  const subject = isRegister
    ? 'TaskFlow — Your 4-Digit Account Verification Code'
    : 'TaskFlow — Your 4-Digit Password Update Verification Code';

  const fromAddress = process.env.SMTP_FROM?.trim() || `TaskFlow <${process.env.SMTP_USER.trim()}>`;

  const textBody = [
    `TaskFlow Verification Code: ${code}`,
    '',
    isRegister
      ? 'Enter this 4-digit code to verify your email address and create your TaskFlow account.'
      : 'Enter this 4-digit code to authorise updating your TaskFlow password.',
    '',
    'This code expires in 5 minutes and can only be used once.',
    'If you did not request this code, you can safely ignore this message.',
    '',
    '— TaskFlow (Plan Smarter. Work Better. Achieve More.)',
  ].join('\n');

  try {
    await transporter.sendMail({
      from: fromAddress,
      to,
      subject,
      text: textBody,
      html: buildOtpHtmlTemplate({ code, purpose, recipientEmail: to }),
    });
  } catch (error) {
    console.error('Gmail SMTP email delivery failed:', error?.message || error);
    const deliveryError = new Error(
      'Failed to send verification email via SMTP. Please check your Gmail SMTP credentials and try again.',
    );
    deliveryError.code = 'EMAIL_DELIVERY_FAILED';
    throw deliveryError;
  }
}

export async function sendPasswordResetEmail({ to, resetUrl }) {
  if (!isSmtpConfigured()) {
    const err = new Error(
      'Email service is not configured. Please configure Gmail SMTP credentials (SMTP_USER and SMTP_PASS) in .env to send password recovery emails.',
    );
    err.code = 'SMTP_NOT_CONFIGURED';
    throw err;
  }

  const transporter = createTransporter();
  const fromAddress = process.env.SMTP_FROM?.trim() || `TaskFlow <${process.env.SMTP_USER.trim()}>`;

  try {
    await transporter.sendMail({
      from: fromAddress,
      to,
      subject: 'TaskFlow — Password Reset Request',
      text: `You requested a password reset for your TaskFlow account.\n\nUse this link within 30 minutes:\n${resetUrl}\n\nIf you did not request this, please ignore this email.`,
      html: `
        <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;max-width:520px;margin:0 auto;padding:28px;color:#0f172a;border:1px solid #e2e8f0;border-radius:12px;">
          <h2 style="margin:0 0 12px;">TaskFlow Password Reset</h2>
          <p style="color:#475569;font-size:14.5px;line-height:1.6;">Click the button below to choose a new password for your TaskFlow account. This link expires in 30 minutes.</p>
          <p style="margin:24px 0;"><a href="${resetUrl}" style="display:inline-block;padding:12px 22px;background:#4f46e5;color:#ffffff;text-decoration:none;border-radius:6px;font-weight:600;">Reset Password</a></p>
          <p style="color:#64748b;font-size:12.5px;">If you did not request this reset, you can safely ignore this email.</p>
        </div>
      `,
    });
  } catch (error) {
    console.error('Password reset email delivery failed:', error?.message || error);
    const deliveryError = new Error(
      'Unable to send password reset email via SMTP. Please verify your SMTP configuration.',
    );
    deliveryError.code = 'EMAIL_DELIVERY_FAILED';
    throw deliveryError;
  }
}
