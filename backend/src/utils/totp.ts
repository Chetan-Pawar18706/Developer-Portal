import { generateSecret, generateURI, verify } from 'otplib';
import QRCode from 'qrcode';
import { env } from '../config/env';

const TOTP_PATTERN = /^\d{6}$/;
const TOTP_ALGORITHM = 'sha1' as const;
const TOTP_DIGITS = 6;
const TOTP_PERIOD_SECONDS = 30;
// Accept one adjacent time step on either side to tolerate small phone clock drift.
const TOTP_EPOCH_TOLERANCE_SECONDS = 60;

export function generateTotpSecret(): string {
  return generateSecret();
}

export function buildTotpUri(accountEmail: string, secret: string): string {
  return generateURI({
    issuer: env.TOTP_ISSUER,
    label: accountEmail,
    secret,
    algorithm: TOTP_ALGORITHM,
    digits: TOTP_DIGITS,
    period: TOTP_PERIOD_SECONDS,
  });
}

export async function verifyTotpCode(code: string, secret: string): Promise<boolean> {
  const normalized = code.replace(/\s+/g, '');

  if (!TOTP_PATTERN.test(normalized)) {
    return false;
  }

  try {
    const result = await verify({
      token: normalized,
      secret,
      algorithm: TOTP_ALGORITHM,
      digits: TOTP_DIGITS,
      period: TOTP_PERIOD_SECONDS,
      epochTolerance: TOTP_EPOCH_TOLERANCE_SECONDS,
    });

    return result.valid;
  } catch {
    return false;
  }
}

export function createTotpQrCode(otpauthUrl: string): Promise<string> {
  return QRCode.toDataURL(otpauthUrl, {
    errorCorrectionLevel: 'M',
    margin: 1,
    width: 260,
    color: {
      dark: '#101828',
      light: '#ffffff',
    },
  });
}
