import { randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { User, type UserDocument } from '../models/user.model';
import { ApiError } from '../utils/ApiError';
import { decryptSecret, encryptSecret } from '../utils/secretCrypto';
import {
  buildTotpUri,
  createTotpQrCode,
  generateTotpSecret,
  verifyTotpCode,
} from '../utils/totp';

const SETUP_TTL_MS = 10 * 60 * 1000;
const BACKUP_CODE_COUNT = 10;
const BACKUP_CODE_HASH_ROUNDS = 10;
const TOTP_PATTERN = /^\d{6}$/;

export type SecondFactorMethod = 'totp' | 'backup_code';

export interface TwoFactorStatus {
  enabled: boolean;
  backupCodesRemaining: number;
  setupPending: boolean;
}

export interface TwoFactorSetupResult {
  secret: string;
  otpauthUrl: string;
  qrCodeDataUrl: string;
  expiresInSeconds: number;
}

export interface BackupCodesResult {
  backupCodes: string[];
}

function normalizeBackupCode(code: string): string {
  return code.replace(/[^a-z0-9]/gi, '').toUpperCase();
}

function createBackupCode(): string {
  const raw = randomBytes(5).toString('hex').toUpperCase();

  return `${raw.slice(0, 5)}-${raw.slice(5)}`;
}

async function createBackupCodes(): Promise<{ plain: string[]; hashed: string[] }> {
  const plain = Array.from({ length: BACKUP_CODE_COUNT }, () => createBackupCode());
  const hashed = await Promise.all(
    plain.map((code) => bcrypt.hash(normalizeBackupCode(code), BACKUP_CODE_HASH_ROUNDS)),
  );

  return { plain, hashed };
}

async function findUserWithTwoFactor(userId: string): Promise<UserDocument> {
  const user = await User.findById(userId).select(
    '+twoFactorSecret +twoFactorPendingSecret +twoFactorPendingExpiresAt ' +
      '+backupCodes +backupCodesGeneratedAt',
  );

  if (!user || !user.isActive) {
    throw new ApiError(404, 'User not found');
  }

  return user;
}

async function assertPassword(userId: string, password: string): Promise<void> {
  const user = await User.findById(userId).select('+passwordHash');

  if (!user || !user.isActive) {
    throw new ApiError(404, 'User not found');
  }

  const matches = await user.comparePassword(password);

  if (!matches) {
    throw new ApiError(401, 'Password is incorrect');
  }
}

async function consumeBackupCode(user: UserDocument, code: string): Promise<boolean> {
  const normalized = normalizeBackupCode(code);

  if (normalized.length < 6) {
    return false;
  }

  for (let index = 0; index < user.backupCodes.length; index += 1) {
    const hash = user.backupCodes[index];

    if (hash && (await bcrypt.compare(normalized, hash))) {
      user.backupCodes.splice(index, 1);
      user.markModified('backupCodes');
      return true;
    }
  }

  return false;
}

async function verifyTotpSecret(user: UserDocument, code: string): Promise<boolean> {
  if (!user.twoFactorSecret || !TOTP_PATTERN.test(code)) {
    return false;
  }

  try {
    return verifyTotpCode(code, decryptSecret(user.twoFactorSecret));
  } catch {
    return false;
  }
}

export async function verifySecondFactor(
  user: UserDocument,
  code: string,
  method: SecondFactorMethod,
): Promise<boolean> {
  if (method === 'totp') {
    return verifyTotpSecret(user, code);
  }

  return consumeBackupCode(user, code);
}

/** Accepts either a TOTP code or a backup code for sensitive 2FA changes. */
export async function verifyAnySecondFactor(
  user: UserDocument,
  code: string,
): Promise<boolean> {
  if (await verifyTotpSecret(user, code)) {
    return true;
  }

  return consumeBackupCode(user, code);
}

export async function getTwoFactorStatus(userId: string): Promise<TwoFactorStatus> {
  const user = await findUserWithTwoFactor(userId);
  const setupPending = Boolean(
    user.twoFactorPendingSecret &&
      user.twoFactorPendingExpiresAt &&
      user.twoFactorPendingExpiresAt.getTime() > Date.now(),
  );

  return {
    enabled: user.twoFactorEnabled,
    backupCodesRemaining: user.backupCodes.length,
    setupPending,
  };
}

export async function startTwoFactorSetup(userId: string): Promise<TwoFactorSetupResult> {
  const user = await findUserWithTwoFactor(userId);

  if (user.twoFactorEnabled) {
    throw new ApiError(409, 'Two-factor authentication is already enabled');
  }

  const pendingIsValid = Boolean(
    user.twoFactorPendingSecret &&
      user.twoFactorPendingExpiresAt &&
      user.twoFactorPendingExpiresAt.getTime() > Date.now(),
  );
  let secret: string | null = null;

  if (pendingIsValid && user.twoFactorPendingSecret) {
    try {
      secret = decryptSecret(user.twoFactorPendingSecret);
    } catch {
      secret = null;
    }
  }

  if (!secret) {
    secret = generateTotpSecret();
    user.twoFactorPendingSecret = encryptSecret(secret);
    user.twoFactorPendingExpiresAt = new Date(Date.now() + SETUP_TTL_MS);
    await user.save();
  }

  const otpauthUrl = buildTotpUri(user.email, secret);
  const qrCodeDataUrl = await createTotpQrCode(otpauthUrl);

  return {
    secret,
    otpauthUrl,
    qrCodeDataUrl,
    expiresInSeconds: Math.max(
      1,
      Math.ceil(((user.twoFactorPendingExpiresAt?.getTime() ?? 0) - Date.now()) / 1000),
    ),
  };
}

export async function enableTwoFactor(
  userId: string,
  code: string,
): Promise<BackupCodesResult> {
  const user = await findUserWithTwoFactor(userId);

  if (user.twoFactorEnabled) {
    throw new ApiError(409, 'Two-factor authentication is already enabled');
  }

  if (
    !user.twoFactorPendingSecret ||
    !user.twoFactorPendingExpiresAt ||
    user.twoFactorPendingExpiresAt.getTime() <= Date.now()
  ) {
    throw new ApiError(400, 'Two-factor setup has expired. Start the setup again.');
  }

  let secret: string;

  try {
    secret = decryptSecret(user.twoFactorPendingSecret);
  } catch {
    throw new ApiError(500, 'Unable to read the two-factor setup. Start again.');
  }

  if (!(await verifyTotpCode(code, secret))) {
    throw new ApiError(400, 'Invalid authentication code. Check your authenticator app.');
  }

  const { plain, hashed } = await createBackupCodes();

  user.twoFactorSecret = user.twoFactorPendingSecret;
  user.twoFactorEnabled = true;
  user.twoFactorPendingSecret = null;
  user.twoFactorPendingExpiresAt = null;
  user.backupCodes = hashed;
  user.backupCodesGeneratedAt = new Date();
  user.twoFactorChallengeHash = null;
  user.twoFactorChallengeExpiresAt = null;
  user.twoFactorChallengeAttempts = 0;
  await user.save();

  return { backupCodes: plain };
}

export async function disableTwoFactor(
  userId: string,
  password: string,
  code: string,
): Promise<void> {
  const user = await findUserWithTwoFactor(userId);

  await assertPassword(userId, password);

  if (!user.twoFactorEnabled) {
    throw new ApiError(400, 'Two-factor authentication is not enabled');
  }

  if (!(await verifyAnySecondFactor(user, code))) {
    throw new ApiError(401, 'Invalid verification code');
  }

  user.twoFactorEnabled = false;
  user.twoFactorSecret = null;
  user.twoFactorPendingSecret = null;
  user.twoFactorPendingExpiresAt = null;
  user.backupCodes = [];
  user.backupCodesGeneratedAt = null;
  user.twoFactorChallengeHash = null;
  user.twoFactorChallengeExpiresAt = null;
  user.twoFactorChallengeAttempts = 0;
  await user.save();
}

export async function regenerateBackupCodes(
  userId: string,
  password: string,
  code: string,
): Promise<BackupCodesResult> {
  const user = await findUserWithTwoFactor(userId);

  await assertPassword(userId, password);

  if (!user.twoFactorEnabled) {
    throw new ApiError(400, 'Two-factor authentication is not enabled');
  }

  if (!(await verifyAnySecondFactor(user, code))) {
    throw new ApiError(401, 'Invalid verification code');
  }

  const { plain, hashed } = await createBackupCodes();

  user.backupCodes = hashed;
  user.backupCodesGeneratedAt = new Date();
  await user.save();

  return { backupCodes: plain };
}
