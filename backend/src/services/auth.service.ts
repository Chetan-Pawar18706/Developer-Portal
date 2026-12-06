import {
  User,
  hashPassword,
  type UserDocument,
  type UserRole,
  type UserTheme,
} from '../models/user.model';
import { ApiError } from '../utils/ApiError';
import {
  TWO_FACTOR_CHALLENGE_TTL_MS,
  TWO_FACTOR_CHALLENGE_TTL_SECONDS,
  hashToken,
  signAccessToken,
  signRefreshToken,
  signTwoFactorToken,
  verifyRefreshToken,
  verifyTwoFactorToken,
} from '../utils/token';
import {
  issueEmailVerification,
  verifyEmailCode,
} from './emailVerification.service';
import {
  verifySecondFactor,
  type SecondFactorMethod,
} from './twoFactor.service';

const MAX_ACTIVE_SESSIONS = 10;
const EMAIL_VERIFICATION_TTL_SECONDS = 10 * 60;

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  avatar: string | null;
  jobTitle: string | null;
  company: string | null;
  location: string | null;
  bio: string | null;
  skills: string[];
  website: string | null;
  github: string | null;
  linkedin: string | null;
  isActive: boolean;
  emailVerified: boolean;
  notificationPrefs: {
    emailOnAssignment: boolean;
    emailOnMention: boolean;
    emailOnStatusChange: boolean;
    emailOnReminder: boolean;
  };
  theme: UserTheme;
  twoFactorEnabled: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface AuthResult {
  user: PublicUser;
  accessToken: string;
  refreshToken: string;
}

export interface TwoFactorChallengeResult {
  twoFactorRequired: true;
  challengeToken: string;
  expiresInSeconds: number;
  email: string;
}

export type LoginResult = AuthResult | TwoFactorChallengeResult;

export interface TwoFactorLoginInput {
  challengeToken: string;
  code: string;
  method: SecondFactorMethod;
}

export interface RegisterInput {
  name: string;
  email: string;
  password: string;
}

export interface RegistrationResult {
  email: string;
  verificationRequired: true;
  expiresInSeconds: number;
}

export interface VerifyEmailInput {
  email: string;
  otp: string;
}

export interface LoginInput {
  email: string;
  password: string;
}

export function toPublicUser(user: UserDocument): PublicUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    avatar: user.avatar,
    jobTitle: user.jobTitle,
    company: user.company,
    location: user.location,
    bio: user.bio,
    skills: [...user.skills],
    website: user.website,
    github: user.github,
    linkedin: user.linkedin,
    isActive: user.isActive,
    emailVerified: user.emailVerified,
    notificationPrefs: {
      emailOnAssignment: user.notificationPrefs.emailOnAssignment,
      emailOnMention: user.notificationPrefs.emailOnMention,
      emailOnStatusChange: user.notificationPrefs.emailOnStatusChange,
      emailOnReminder: user.notificationPrefs.emailOnReminder,
    },
    theme: user.theme,
    twoFactorEnabled: user.twoFactorEnabled,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

async function issueTokens(
  user: UserDocument,
): Promise<{ accessToken: string; refreshToken: string }> {
  const accessToken = signAccessToken(user.id, user.role);
  const refreshToken = signRefreshToken(user.id, user.role);
  const currentHashes = Array.isArray(user.refreshTokenHashes)
    ? user.refreshTokenHashes
    : [];

  user.refreshTokenHashes = [...currentHashes, hashToken(refreshToken)].slice(
    -MAX_ACTIVE_SESSIONS,
  );
  // Keep the legacy field empty so old deployments do not keep a usable session.
  user.refreshTokenHash = null;
  await user.save();

  return { accessToken, refreshToken };
}

export async function registerUser(input: RegisterInput): Promise<RegistrationResult> {
  const existingUser = await User.exists({ email: input.email });

  if (existingUser) {
    throw new ApiError(409, 'Email is already registered');
  }

  const passwordHash = await hashPassword(input.password);
  const user = await User.create({
    name: input.name,
    email: input.email,
    passwordHash,
    role: 'client',
    emailVerified: false,
  });

  try {
    await issueEmailVerification(user);
  } catch (error: unknown) {
    await User.deleteOne({ _id: user._id });
    console.error('Failed to queue the email verification message:', error);
    throw new ApiError(502, 'Unable to send the verification email. Please try again.');
  }

  return {
    email: user.email,
    verificationRequired: true,
    expiresInSeconds: EMAIL_VERIFICATION_TTL_SECONDS,
  };
}

export async function verifyEmail(input: VerifyEmailInput): Promise<AuthResult> {
  const user = await verifyEmailCode(input.email, input.otp);
  const tokens = await issueTokens(user);

  return { user: toPublicUser(user), ...tokens };
}

export async function loginUser(input: LoginInput): Promise<LoginResult> {
  const user = await User.findOne({ email: input.email }).select(
    '+passwordHash +refreshTokenHashes +twoFactorChallengeHash ' +
      '+twoFactorChallengeExpiresAt +twoFactorChallengeAttempts',
  );

  if (!user) {
    throw new ApiError(401, 'Invalid email or password');
  }

  if (!user.isActive) {
    throw new ApiError(403, 'Account is deactivated');
  }

  const passwordMatches = await user.comparePassword(input.password);

  if (!passwordMatches) {
    throw new ApiError(401, 'Invalid email or password');
  }

  if (!user.emailVerified) {
    throw new ApiError(
      403,
      'Please verify your email address before signing in',
    );
  }

  if (user.twoFactorEnabled) {
    const challengeToken = signTwoFactorToken(user.id);

    // Only one login challenge can be active per user. Storing the hash also
    // makes the short-lived JWT single-use and lets us count wrong attempts.
    user.twoFactorChallengeHash = hashToken(challengeToken);
    user.twoFactorChallengeExpiresAt = new Date(
      Date.now() + TWO_FACTOR_CHALLENGE_TTL_MS,
    );
    user.twoFactorChallengeAttempts = 0;
    await user.save();

    return {
      twoFactorRequired: true,
      challengeToken,
      expiresInSeconds: TWO_FACTOR_CHALLENGE_TTL_SECONDS,
      email: user.email,
    };
  }

  const tokens = await issueTokens(user);

  return { user: toPublicUser(user), ...tokens };
}

export async function verifyTwoFactorLogin(
  input: TwoFactorLoginInput,
): Promise<AuthResult> {
  let payload;

  try {
    payload = verifyTwoFactorToken(input.challengeToken);
  } catch {
    throw new ApiError(401, 'Two-factor session expired. Sign in again.');
  }

  const user = await User.findById(payload.sub).select(
    '+twoFactorSecret +backupCodes +refreshTokenHashes ' +
      '+twoFactorChallengeHash +twoFactorChallengeExpiresAt ' +
      '+twoFactorChallengeAttempts',
  );

  if (!user || !user.isActive || !user.twoFactorEnabled) {
    throw new ApiError(401, 'Two-factor authentication is not available for this session');
  }

  if (!user.emailVerified) {
    throw new ApiError(403, 'Please verify your email address before signing in');
  }

  const challengeIsValid = Boolean(
    user.twoFactorChallengeHash &&
      user.twoFactorChallengeHash === hashToken(input.challengeToken) &&
      user.twoFactorChallengeExpiresAt &&
      user.twoFactorChallengeExpiresAt.getTime() > Date.now(),
  );

  if (!challengeIsValid) {
    throw new ApiError(401, 'Two-factor session expired. Sign in again.');
  }

  if (user.twoFactorChallengeAttempts >= 5) {
    user.twoFactorChallengeHash = null;
    user.twoFactorChallengeExpiresAt = null;
    user.twoFactorChallengeAttempts = 0;
    await user.save();
    throw new ApiError(429, 'Too many incorrect attempts. Sign in again.');
  }

  const codeIsValid = await verifySecondFactor(user, input.code, input.method);

  if (!codeIsValid) {
    const nextAttempts = user.twoFactorChallengeAttempts + 1;

    if (nextAttempts >= 5) {
      user.twoFactorChallengeHash = null;
      user.twoFactorChallengeExpiresAt = null;
      user.twoFactorChallengeAttempts = 0;
      await user.save();
      throw new ApiError(429, 'Too many incorrect attempts. Sign in again.');
    }

    user.twoFactorChallengeAttempts = nextAttempts;
    await user.save();

    const remaining = 5 - nextAttempts;
    throw new ApiError(
      400,
      `Invalid code. ${remaining} attempt${remaining === 1 ? '' : 's'} left.`,
    );
  }

  // A successful verification consumes the challenge and any used backup code.
  user.twoFactorChallengeHash = null;
  user.twoFactorChallengeExpiresAt = null;
  user.twoFactorChallengeAttempts = 0;
  const tokens = await issueTokens(user);

  return { user: toPublicUser(user), ...tokens };
}

export async function refreshSession(refreshToken: string | undefined): Promise<AuthResult> {
  if (!refreshToken) {
    throw new ApiError(401, 'Refresh token is missing');
  }

  let payload;

  try {
    payload = verifyRefreshToken(refreshToken);
  } catch {
    throw new ApiError(401, 'Invalid or expired refresh token');
  }

  if (payload.type !== 'refresh') {
    throw new ApiError(401, 'Invalid refresh token');
  }

  const user = await User.findById(payload.sub).select(
    '+refreshTokenHash +refreshTokenHashes',
  );

  if (!user || !user.isActive) {
    throw new ApiError(401, 'Invalid refresh token');
  }

  const currentHash = hashToken(refreshToken);
  const hashes = Array.isArray(user.refreshTokenHashes) ? user.refreshTokenHashes : [];
  const isKnownSession =
    hashes.includes(currentHash) || user.refreshTokenHash === currentHash;

  if (!isKnownSession) {
    throw new ApiError(401, 'Invalid refresh token');
  }

  // Rotate only the presented session so other devices stay signed in.
  user.refreshTokenHashes = hashes.filter((tokenHash) => tokenHash !== currentHash);
  user.refreshTokenHash = null;
  const tokens = await issueTokens(user);

  return { user: toPublicUser(user), ...tokens };
}

export async function logoutUser(refreshToken: string | undefined): Promise<void> {
  if (!refreshToken) {
    return;
  }

  try {
    const payload = verifyRefreshToken(refreshToken);
    await User.findByIdAndUpdate(payload.sub, {
      $pull: { refreshTokenHashes: hashToken(refreshToken) },
      $set: { refreshTokenHash: null },
    });
  } catch {
    // Logout is idempotent; an invalid or expired token still clears the cookie.
  }
}

export async function getCurrentUser(userId: string): Promise<PublicUser> {
  const user = await User.findById(userId);

  if (!user || !user.isActive) {
    throw new ApiError(404, 'User not found');
  }

  return toPublicUser(user);
}
