import { createHash, randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import type { UserRole } from '../models/user.model';

export interface TokenPayload {
  sub: string;
  role: UserRole;
  type: 'access' | 'refresh';
}

export interface PasswordResetTokenPayload {
  sub: string;
  type: 'password-reset';
  purpose: 'password-reset';
}

export interface TwoFactorTokenPayload {
  sub: string;
  type: 'two-factor';
  purpose: 'two-factor';
  jti: string;
}

const ACCESS_TOKEN_TTL = '15m';
const REFRESH_TOKEN_TTL = '7d';
const PASSWORD_RESET_TOKEN_TTL = '10m';
const TWO_FACTOR_TOKEN_TTL = '5m';

export const TWO_FACTOR_CHALLENGE_TTL_SECONDS = 5 * 60;
export const TWO_FACTOR_CHALLENGE_TTL_MS = TWO_FACTOR_CHALLENGE_TTL_SECONDS * 1000;

export function signAccessToken(userId: string, role: UserRole): string {
  const payload: TokenPayload = { sub: userId, role, type: 'access' };
  return jwt.sign(payload, env.JWT_SECRET, { expiresIn: ACCESS_TOKEN_TTL });
}

export function signRefreshToken(userId: string, role: UserRole): string {
  const payload: TokenPayload = { sub: userId, role, type: 'refresh' };
  return jwt.sign(payload, env.JWT_REFRESH_SECRET, {
    expiresIn: REFRESH_TOKEN_TTL,
    jwtid: randomUUID(),
  });
}

export function verifyAccessToken(token: string): TokenPayload {
  return jwt.verify(token, env.JWT_SECRET) as TokenPayload;
}

export function verifyRefreshToken(token: string): TokenPayload {
  return jwt.verify(token, env.JWT_REFRESH_SECRET) as TokenPayload;
}

export function signPasswordResetToken(userId: string): string {
  const payload: PasswordResetTokenPayload = {
    sub: userId,
    type: 'password-reset',
    purpose: 'password-reset',
  };

  return jwt.sign(payload, env.JWT_RESET_SECRET, { expiresIn: PASSWORD_RESET_TOKEN_TTL });
}

export function verifyPasswordResetToken(token: string): PasswordResetTokenPayload {
  const payload = jwt.verify(token, env.JWT_RESET_SECRET) as PasswordResetTokenPayload;

  if (payload.type !== 'password-reset' || payload.purpose !== 'password-reset') {
    throw new Error('Invalid password reset token');
  }

  return payload;
}

export function signTwoFactorToken(userId: string): string {
  const payload: Omit<TwoFactorTokenPayload, 'jti'> = {
    sub: userId,
    type: 'two-factor',
    purpose: 'two-factor',
  };

  return jwt.sign(payload, env.JWT_SECRET, {
    expiresIn: TWO_FACTOR_TOKEN_TTL,
    jwtid: randomUUID(),
  });
}

export function verifyTwoFactorToken(token: string): TwoFactorTokenPayload {
  const payload = jwt.verify(token, env.JWT_SECRET) as TwoFactorTokenPayload;

  if (payload.type !== 'two-factor' || payload.purpose !== 'two-factor') {
    throw new Error('Invalid two-factor token');
  }

  return payload;
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
