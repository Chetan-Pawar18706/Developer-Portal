import { randomInt } from 'node:crypto';
import { compare } from 'bcryptjs';
import { PasswordReset } from '../models/passwordReset.model';
import { User, hashPassword } from '../models/user.model';
import { ApiError } from '../utils/ApiError';
import { signPasswordResetToken, verifyPasswordResetToken } from '../utils/token';
import { sendOtpEmail, sendPasswordChangedEmail } from './mail.service';

const OTP_TTL_MS = 10 * 60 * 1000;
const OTP_MAX_ATTEMPTS = 5;
const OTP_RESEND_COOLDOWN_MS = 60 * 1000;

function createOtp(): string {
  return randomInt(0, 1_000_000).toString().padStart(6, '0');
}

function cooldownSecondsRemaining(lastSentAt: Date): number {
  const remainingMs = lastSentAt.getTime() + OTP_RESEND_COOLDOWN_MS - Date.now();

  return Math.max(0, Math.ceil(remainingMs / 1000));
}

async function issueOtp(email: string): Promise<void> {
  const user = await User.findOne({ email, isActive: true }).select('_id email');

  // Unknown or inactive accounts get the same generic response as known accounts.
  // No OTP document is created, so there is nothing to leak or clean up.
  if (!user) {
    return;
  }

  const existing = await PasswordReset.findOne({ email }).select('lastSentAt');

  if (existing) {
    const waitSeconds = cooldownSecondsRemaining(existing.lastSentAt);

    if (waitSeconds > 0) {
      throw new ApiError(
        429,
        `Please wait ${waitSeconds} seconds before requesting a new verification code`,
      );
    }
  }

  const otp = createOtp();
  const otpHash = await hashPassword(otp);
  const now = new Date();

  const reset = await PasswordReset.findOneAndUpdate(
    { email },
    {
      $set: {
        userId: user._id,
        email: user.email,
        otpHash,
        expiresAt: new Date(now.getTime() + OTP_TTL_MS),
        attempts: 0,
        lastSentAt: now,
      },
    },
    {
      new: true,
      upsert: true,
      setDefaultsOnInsert: true,
    },
  );

  if (!reset) {
    throw new ApiError(500, 'Unable to create the verification code. Please try again.');
  }

  try {
    await sendOtpEmail(user.email, otp);
  } catch (error) {
    // Do not leave an OTP that the user never received.
    await PasswordReset.deleteOne({ _id: reset._id });
    console.error('Failed to send password reset OTP:', error);
    throw new ApiError(502, 'Unable to send the verification code. Please try again.');
  }
}

export async function sendOtp(email: string): Promise<void> {
  await issueOtp(email);
}

export async function resendOtp(email: string): Promise<void> {
  await issueOtp(email);
}

export interface VerifyOtpResult {
  resetToken: string;
  email: string;
}

export async function verifyOtp(email: string, otp: string): Promise<VerifyOtpResult> {
  const reset = await PasswordReset.findOne({ email }).select('+otpHash');

  if (!reset) {
    throw new ApiError(400, 'Invalid or expired verification code');
  }

  if (reset.expiresAt.getTime() <= Date.now()) {
    await PasswordReset.deleteOne({ _id: reset._id });
    throw new ApiError(400, 'Verification code has expired. Request a new code.');
  }

  if (reset.attempts >= OTP_MAX_ATTEMPTS) {
    await PasswordReset.deleteOne({ _id: reset._id });
    throw new ApiError(429, 'Too many incorrect attempts. Request a new code.');
  }

  const matches = await compare(otp, reset.otpHash);

  if (!matches) {
    const nextAttempts = reset.attempts + 1;

    if (nextAttempts >= OTP_MAX_ATTEMPTS) {
      await PasswordReset.deleteOne({ _id: reset._id });
      throw new ApiError(429, 'Too many incorrect attempts. Request a new code.');
    }

    reset.attempts = nextAttempts;
    await reset.save();

    const remaining = OTP_MAX_ATTEMPTS - nextAttempts;
    throw new ApiError(
      400,
      `Invalid verification code. ${remaining} attempt${remaining === 1 ? '' : 's'} left.`,
    );
  }

  const user = await User.findOne({ _id: reset.userId, isActive: true }).select('_id email');

  if (!user) {
    await PasswordReset.deleteOne({ _id: reset._id });
    throw new ApiError(400, 'Invalid or expired verification code');
  }

  // OTPs are single-use.
  await PasswordReset.deleteOne({ _id: reset._id });

  return {
    resetToken: signPasswordResetToken(user.id),
    email: user.email,
  };
}

export async function resetPassword(resetToken: string, password: string): Promise<void> {
  let payload;

  try {
    payload = verifyPasswordResetToken(resetToken);
  } catch {
    throw new ApiError(401, 'Reset session expired. Start the password reset again.');
  }

  const user = await User.findById(payload.sub);

  if (!user || !user.isActive) {
    throw new ApiError(400, 'Invalid or expired password reset request');
  }

  user.passwordHash = await hashPassword(password);
  // There is one stored refresh-token hash per user, so clearing it signs out
  // every device that still holds a refresh token.
  user.refreshTokenHash = null;
  // A password reset also invalidates any half-finished 2FA login challenge.
  user.twoFactorChallengeHash = null;
  user.twoFactorChallengeExpiresAt = null;
  user.twoFactorChallengeAttempts = 0;
  await user.save();

  await PasswordReset.deleteMany({ userId: user._id });

  try {
    await sendPasswordChangedEmail(user.email);
  } catch (error) {
    // The password change has already succeeded. Email delivery must not roll it back.
    console.error('Failed to send password changed confirmation email:', error);
  }
}
