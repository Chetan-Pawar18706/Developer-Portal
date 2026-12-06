import { enqueueEmail } from './emailQueue.service';
import { EMAIL_LOGO_CID, escapeHtml } from './emailTransport.service';

const OTP_EXPIRY_MINUTES = 10;

function renderEmailShell(title: string, body: string): string {
  return `
    <div style="margin:0;padding:24px;background:#f4f6f8;font-family:Arial,sans-serif;color:#1f2937;">
      <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width:600px;margin:0 auto;background:#ffffff;border-radius:12px;overflow:hidden;">
        <tr>
          <td style="padding:18px 24px;background:#1d4ed8;color:#ffffff;font-size:20px;font-weight:700;">
            <img src="cid:${EMAIL_LOGO_CID}" alt="DevPortal" width="28" height="28" style="display:inline-block;vertical-align:middle;margin-right:10px;border-radius:8px;" />DevPortal
          </td>
        </tr>
        <tr>
          <td style="padding:28px 24px 8px;font-size:20px;font-weight:700;">${title}</td>
        </tr>
        <tr>
          <td style="padding:8px 24px 24px;font-size:15px;line-height:1.6;">${body}</td>
        </tr>
        <tr>
          <td style="padding:16px 24px;border-top:1px solid #e5e7eb;color:#6b7280;font-size:12px;">
            This is an automated message from DevPortal. Please do not reply to this email.
          </td>
        </tr>
      </table>
    </div>
  `.trim();
}

export async function sendOtpEmail(to: string, otp: string): Promise<void> {
  const safeOtp = escapeHtml(otp);

  await enqueueEmail({
    to,
    subject: 'Your DevPortal verification code',
    text: [
      'Your DevPortal verification code is:',
      '',
      otp,
      '',
      `This code expires in ${OTP_EXPIRY_MINUTES} minutes.`,
      "If you didn't request a password reset, you can safely ignore this email.",
    ].join('\n'),
    html: renderEmailShell(
      'Reset your password',
      `
        <p style="margin:0 0 16px;">Use the verification code below to continue resetting your password.</p>
        <p style="margin:0 0 8px;font-size:13px;color:#6b7280;text-transform:uppercase;letter-spacing:0.08em;">Verification code</p>
        <p style="margin:0 0 18px;font-size:34px;line-height:1.2;font-weight:700;letter-spacing:0.28em;color:#1d4ed8;">${safeOtp}</p>
        <p style="margin:0 0 10px;">This code expires in <strong>${OTP_EXPIRY_MINUTES} minutes</strong>.</p>
        <p style="margin:0;color:#6b7280;">If you didn't request a password reset, you can safely ignore this email.</p>
      `,
    ),
  });
}

export async function sendEmailVerificationEmail(to: string, otp: string): Promise<void> {
  const safeOtp = escapeHtml(otp);

  await enqueueEmail({
    to,
    subject: 'Verify your DevPortal email address',
    text: [
      'Welcome to DevPortal. Use this code to verify your email address:',
      '',
      otp,
      '',
      `This code expires in ${OTP_EXPIRY_MINUTES} minutes.`,
      "If you didn't create this account, you can safely ignore this email.",
    ].join('\n'),
    html: renderEmailShell(
      'Verify your email address',
      `
        <p style="margin:0 0 16px;">Welcome to DevPortal. Use the code below to verify your email address and finish creating your account.</p>
        <p style="margin:0 0 8px;font-size:13px;color:#6b7280;text-transform:uppercase;letter-spacing:0.08em;">Verification code</p>
        <p style="margin:0 0 18px;font-size:34px;line-height:1.2;font-weight:700;letter-spacing:0.28em;color:#1d4ed8;">${safeOtp}</p>
        <p style="margin:0 0 10px;">This code expires in <strong>${OTP_EXPIRY_MINUTES} minutes</strong>.</p>
        <p style="margin:0;color:#6b7280;">If you didn't create this account, you can safely ignore this email.</p>
      `,
    ),
  });
}

export async function sendPasswordChangedEmail(to: string): Promise<void> {
  await enqueueEmail({
    to,
    subject: 'Your DevPortal password was changed',
    text: [
      'Your DevPortal password was changed successfully.',
      '',
      'All other signed-in sessions have been signed out.',
      "If you didn't make this change, reset your password again and contact your administrator immediately.",
    ].join('\n'),
    html: renderEmailShell(
      'Password changed',
      `
        <p style="margin:0 0 12px;">Your DevPortal password was changed successfully.</p>
        <p style="margin:0 0 12px;">All other signed-in sessions have been signed out.</p>
        <p style="margin:0;color:#6b7280;">If you didn't make this change, reset your password again and contact your administrator immediately.</p>
      `,
    ),
  });
}
