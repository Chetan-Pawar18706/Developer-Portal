import nodemailer from 'nodemailer';
import { DEVPORTAL_LOGO_DATA_URL } from '../assets/brand-logo';
import { env } from '../config/env';
import { escapeHtml } from './email.service';

export async function sendPasswordResetEmail(to: string, resetUrl: string): Promise<void> {
  if (env.NODE_ENV === 'test') {
    return;
  }

  const transporter = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_PORT === 465,
    auth: {
      user: env.SMTP_USER,
      pass: env.SMTP_PASS,
    },
  });

  const safeResetUrl = escapeHtml(resetUrl);

  await transporter.sendMail({
    from: env.SMTP_FROM,
    to,
    subject: 'Reset your password',
    text: `Reset your password using this link (valid for 1 hour): ${resetUrl}`,
    html: `<div style="margin:0;padding:24px;background:#f4f6f8;font-family:Arial,sans-serif;color:#1f2937;"><table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width:600px;margin:0 auto;background:#ffffff;border-radius:12px;overflow:hidden;"><tr><td style="padding:18px 24px;background:#1d4ed8;color:#ffffff;font-size:20px;font-weight:700;"><img src="${DEVPORTAL_LOGO_DATA_URL}" alt="DevPortal" width="28" height="28" style="display:inline-block;vertical-align:middle;margin-right:10px;border-radius:8px;" />DevPortal</td></tr><tr><td style="padding:24px;"><p>Reset your password by clicking <a href="${safeResetUrl}">this link</a>.</p><p>The link is valid for 1 hour.</p></td></tr></table></div>`,
  });
}
