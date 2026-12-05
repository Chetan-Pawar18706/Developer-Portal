import { createHmac, randomBytes } from 'node:crypto';
import QRCode from 'qrcode';
import { env } from '../config/env';

const TOTP_PATTERN = /^\d{6}$/;
const TOTP_ALGORITHM = 'sha1' as const;
const TOTP_DIGITS = 6;
const TOTP_PERIOD_SECONDS = 30;
const TOTP_EPOCH_TOLERANCE_SECONDS = 120;

export function generateTotpSecret(): string {
  return encodeBase32(randomBytes(20));
}

export function buildTotpUri(accountEmail: string, secret: string): string {
  const issuer = encodeURIComponent(env.TOTP_ISSUER);
  const label = encodeURIComponent(accountEmail);

  return `otpauth://totp/${issuer}:${label}?secret=${secret}&issuer=${issuer}&algorithm=SHA1&digits=${TOTP_DIGITS}&period=${TOTP_PERIOD_SECONDS}`;
}

export async function verifyTotpCode(code: string, secret: string): Promise<boolean> {
  const normalized = code.replace(/\s+/g, '');

  if (!TOTP_PATTERN.test(normalized)) {
    return false;
  }

  try {
    const currentTimeStep = Math.floor(Date.now() / 1000 / TOTP_PERIOD_SECONDS);
    const window = Math.floor(TOTP_EPOCH_TOLERANCE_SECONDS / TOTP_PERIOD_SECONDS);

    for (let offset = -window; offset <= window; offset += 1) {
      if (generateTotpCode(secret, currentTimeStep + offset) === normalized) {
        return true;
      }
    }

    return false;
  } catch {
    return false;
  }
}

export function generateTotpCode(
  secret: string,
  timeStep = Math.floor(Date.now() / 1000 / TOTP_PERIOD_SECONDS),
): string {
  const secretBytes = decodeBase32(secret);
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(timeStep));

  const hmac = createHmac(TOTP_ALGORITHM, secretBytes).update(counter).digest();
  const offset = hmac[hmac.length - 1]! & 0x0f;
  const value =
    ((hmac[offset]! & 0x7f) << 24) |
    ((hmac[offset + 1]! & 0xff) << 16) |
    ((hmac[offset + 2]! & 0xff) << 8) |
    (hmac[offset + 3]! & 0xff);

  return (value % 10 ** TOTP_DIGITS).toString().padStart(TOTP_DIGITS, '0');
}

function encodeBase32(bytes: Buffer): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = 0;
  let value = 0;
  let output = '';

  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;

    while (bits >= 5) {
      output += alphabet[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }

  if (bits > 0) {
    output += alphabet[(value << (5 - bits)) & 31];
  }

  return output;
}

function decodeBase32(input: string): Buffer {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const normalized = input.replace(/[\s=]/g, '').toUpperCase();
  const bytes: number[] = [];
  let bits = 0;
  let value = 0;

  for (const character of normalized) {
    const index = alphabet.indexOf(character);
    if (index < 0) {
      throw new Error('Invalid Base32 secret');
    }

    value = (value << 5) | index;
    bits += 5;

    if (bits >= 8) {
      bits -= 8;
      bytes.push((value >>> bits) & 0xff);
    }
  }

  return Buffer.from(bytes);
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
