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
  verifySecondFactor,
  type SecondFactorMethod,
} from './twoFactor.service';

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

  user.refreshTokenHash = hashToken(refreshToken);
  await user.save();

  return { accessToken, refreshToken };
}

export async function registerUser(input: RegisterInput): Promise<AuthResult> {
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
  });

  const tokens = await issueTokens(user);

  return { user: toPublicUser(user), ...tokens };
}

export async function loginUser(input: LoginInput): Promise<LoginResult> {
  const user = await User.findOne({ email: input.email }).select(
    '+passwordHash +twoFactorChallengeHash +twoFactorChallengeExpiresAt ' +
      '+twoFactorChallengeAttempts',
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
    '+twoFactorSecret +backupCodes +twoFactorChallengeHash ' +
      '+twoFactorChallengeExpiresAt +twoFactorChallengeAttempts',
  );

  if (!user || !user.isActive || !user.twoFactorEnabled) {
    throw new ApiError(401, 'Two-factor authentication is not available for this session');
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

  const user = await User.findById(payload.sub).select('+refreshTokenHash');

  if (!user || !user.isActive) {
    throw new ApiError(401, 'Invalid refresh token');
  }

  if (!user.refreshTokenHash || user.refreshTokenHash !== hashToken(refreshToken)) {
    throw new ApiError(401, 'Invalid refresh token');
  }

  const tokens = await issueTokens(user);

  return { user: toPublicUser(user), ...tokens };
}

export async function logoutUser(refreshToken: string | undefined): Promise<void> {
  if (!refreshToken) {
    return;
  }

  try {
    const payload = verifyRefreshToken(refreshToken);
    await User.findByIdAndUpdate(payload.sub, { $set: { refreshTokenHash: null } });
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
