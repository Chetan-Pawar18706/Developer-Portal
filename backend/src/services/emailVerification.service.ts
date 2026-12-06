import { randomInt } from 'node:crypto';
import { compare, hash } from 'bcryptjs';
import { EmailVerification } from '../models/emailVerification.model';
import { User, type UserDocument } from '../models/user.model';
import { ApiError } from '../utils/ApiError';
import { sendEmailVerificationEmail } from './mail.service';

const OTP_TTL_MS = 10 * 60 * 1000;
const OTP_MAX_ATTEMPTS = 5;
const OTP_HASH_ROUNDS = 10;

function createOtp(): string {
  return randomInt(0, 1_000_000).toString().padStart(6, '0');
}

async function issueCode(user: UserDocument, otp: string): Promise<void> {
  const otpHash = await hash(otp, OTP_HASH_ROUNDS);
  const now = new Date();

  await EmailVerification.findOneAndUpdate(
    { user: user._id },
    {
      $set: {
        email: user.email,
        otpHash,
        expiresAt: new Date(now.getTime() + OTP_TTL_MS),
        attempts: 0,
        lastSentAt: now,
      },
    },
    {
      returnDocument: 'after',
      upsert: true,
      setDefaultsOnInsert: true,
    },
  );

  try {
    await sendEmailVerificationEmail(user.email, otp);
  } catch (error: unknown) {
    // Do not leave a code the user can never receive if the queue write fails.
    await EmailVerification.deleteOne({ user: user._id });
    throw error;
  }
}

export async function issueEmailVerification(user: UserDocument): Promise<void> {
  if (user.emailVerified) {
    return;
  }

  await issueCode(user, createOtp());
}

export async function resendEmailVerification(email: string): Promise<void> {
  const user = await User.findOne({ email, isActive: true });

  // Unknown and already-verified addresses get the same generic response.
  if (!user || user.emailVerified) {
    return;
  }

  await issueCode(user, createOtp());
}

export async function verifyEmailCode(email: string, otp: string): Promise<UserDocument> {
  const verification = await EmailVerification.findOne({ email }).select('+otpHash');

  if (!verification) {
    throw new ApiError(400, 'Invalid or expired verification code');
  }

  if (verification.expiresAt.getTime() <= Date.now()) {
    await EmailVerification.deleteOne({ _id: verification._id });
    throw new ApiError(400, 'Verification code has expired. Request a new code.');
  }

  if (verification.attempts >= OTP_MAX_ATTEMPTS) {
    await EmailVerification.deleteOne({ _id: verification._id });
    throw new ApiError(429, 'Too many incorrect attempts. Request a new code.');
  }

  const matches = await compare(otp, verification.otpHash);

  if (!matches) {
    const nextAttempts = verification.attempts + 1;

    if (nextAttempts >= OTP_MAX_ATTEMPTS) {
      await EmailVerification.deleteOne({ _id: verification._id });
      throw new ApiError(429, 'Too many incorrect attempts. Request a new code.');
    }

    verification.attempts = nextAttempts;
    await verification.save();

    const remaining = OTP_MAX_ATTEMPTS - nextAttempts;
    throw new ApiError(
      400,
      `Invalid verification code. ${remaining} attempt${remaining === 1 ? '' : 's'} left.`,
    );
  }

  const user = await User.findById(verification.user);

  if (!user || !user.isActive) {
    await EmailVerification.deleteOne({ _id: verification._id });
    throw new ApiError(400, 'Invalid or expired verification request');
  }

  user.emailVerified = true;
  await user.save();
  await EmailVerification.deleteOne({ _id: verification._id });

  return user;
}
