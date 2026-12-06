import type { Request, Response } from 'express';
import * as authService from '../services/auth.service';
import * as emailVerificationService from '../services/emailVerification.service';
import * as passwordResetService from '../services/passwordReset.service';
import * as twoFactorService from '../services/twoFactor.service';
import * as userService from '../services/user.service';
import type {
  EnableTwoFactorInput,
  LoginInput,
  RegisterInput,
  ResendEmailVerificationInput,
  ResendOtpInput,
  ResetPasswordInput,
  SendOtpInput,
  TwoFactorPasswordCodeInput,
  TwoFactorSetupInput,
  UpdateProfileInput,
  VerifyEmailInput,
  VerifyOtpInput,
  VerifyTwoFactorInput,
} from '../routes/auth.schemas';
import { ApiError } from '../utils/ApiError';
import {
  clearRefreshCookie,
  REFRESH_COOKIE_NAME,
  readRefreshCookie,
  refreshCookieOptions,
} from '../utils/cookies';
import { sendSuccess } from '../utils/response';

export async function register(req: Request, res: Response): Promise<void> {
  const result = await authService.registerUser(req.body as RegisterInput);

  sendSuccess(
    res,
    result,
    'Account created. Check your email for the verification code.',
    201,
  );
}

export async function verifyEmail(req: Request, res: Response): Promise<void> {
  const result = await authService.verifyEmail(req.body as VerifyEmailInput);

  res.cookie(REFRESH_COOKIE_NAME, result.refreshToken, refreshCookieOptions);
  sendSuccess(
    res,
    { user: result.user, accessToken: result.accessToken },
    'Email verified successfully',
  );
}

export async function resendEmailVerification(req: Request, res: Response): Promise<void> {
  const { email } = req.body as ResendEmailVerificationInput;

  await emailVerificationService.resendEmailVerification(email);
  sendSuccess(
    res,
    null,
    'If that email is registered and unverified, a new verification code has been sent',
  );
}

export async function login(req: Request, res: Response): Promise<void> {
  const result = await authService.loginUser(req.body as LoginInput);

  if ('twoFactorRequired' in result) {
    sendSuccess(res, result, 'Two-factor authentication required');
    return;
  }

  res.cookie(REFRESH_COOKIE_NAME, result.refreshToken, refreshCookieOptions);
  sendSuccess(res, { user: result.user, accessToken: result.accessToken }, 'Login successful');
}

function requireUserId(req: Request): string {
  if (!req.user) {
    throw new ApiError(401, 'Authentication required');
  }

  return req.user.id;
}

export async function verifyTwoFactor(req: Request, res: Response): Promise<void> {
  const result = await authService.verifyTwoFactorLogin(
    req.body as VerifyTwoFactorInput,
  );

  res.cookie(REFRESH_COOKIE_NAME, result.refreshToken, refreshCookieOptions);
  sendSuccess(
    res,
    { user: result.user, accessToken: result.accessToken },
    'Login successful',
  );
}

export async function getTwoFactorStatus(req: Request, res: Response): Promise<void> {
  const status = await twoFactorService.getTwoFactorStatus(requireUserId(req));
  sendSuccess(res, status);
}

export async function setupTwoFactor(req: Request, res: Response): Promise<void> {
  const { reset } = req.body as TwoFactorSetupInput;
  const setup = await twoFactorService.startTwoFactorSetup(requireUserId(req), reset);
  sendSuccess(res, setup, 'Scan the QR code with your authenticator app');
}

export async function enableTwoFactor(req: Request, res: Response): Promise<void> {
  const { code } = req.body as EnableTwoFactorInput;
  const result = await twoFactorService.enableTwoFactor(requireUserId(req), code);
  sendSuccess(res, result, 'Two-factor authentication enabled');
}

export async function disableTwoFactor(req: Request, res: Response): Promise<void> {
  const { password, code } = req.body as TwoFactorPasswordCodeInput;
  await twoFactorService.disableTwoFactor(requireUserId(req), password, code);
  sendSuccess(res, null, 'Two-factor authentication disabled');
}

export async function regenerateBackupCodes(req: Request, res: Response): Promise<void> {
  const { password, code } = req.body as TwoFactorPasswordCodeInput;
  const result = await twoFactorService.regenerateBackupCodes(
    requireUserId(req),
    password,
    code,
  );
  sendSuccess(res, result, 'New backup codes generated');
}

export async function refresh(req: Request, res: Response): Promise<void> {
  const result = await authService.refreshSession(readRefreshCookie(req));

  res.cookie(REFRESH_COOKIE_NAME, result.refreshToken, refreshCookieOptions);
  sendSuccess(res, { user: result.user, accessToken: result.accessToken }, 'Session refreshed');
}

export async function logout(req: Request, res: Response): Promise<void> {
  await authService.logoutUser(readRefreshCookie(req));

  clearRefreshCookie(res);
  sendSuccess(res, null, 'Logged out successfully');
}

export async function sendOtp(req: Request, res: Response): Promise<void> {
  const { email } = req.body as SendOtpInput;

  await passwordResetService.sendOtp(email);
  sendSuccess(res, null, 'If that email is registered, a verification code has been sent');
}

export async function resendOtp(req: Request, res: Response): Promise<void> {
  const { email } = req.body as ResendOtpInput;

  await passwordResetService.resendOtp(email);
  sendSuccess(res, null, 'If that email is registered, a verification code has been sent');
}

export async function verifyOtp(req: Request, res: Response): Promise<void> {
  const { email, otp } = req.body as VerifyOtpInput;

  const result = await passwordResetService.verifyOtp(email, otp);
  sendSuccess(res, result, 'Verification code accepted');
}

export async function resetPassword(req: Request, res: Response): Promise<void> {
  const { resetToken, password } = req.body as ResetPasswordInput;

  await passwordResetService.resetPassword(resetToken, password);
  clearRefreshCookie(res);
  sendSuccess(res, null, 'Password reset successful');
}

export async function me(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    throw new ApiError(401, 'Authentication required');
  }

  const user = await authService.getCurrentUser(req.user.id);
  sendSuccess(res, { user });
}

export async function updateProfile(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    throw new ApiError(401, 'Authentication required');
  }

  const user = await userService.updateProfile(
    req.user.id,
    req.body as UpdateProfileInput,
  );
  sendSuccess(res, { user }, 'Profile updated');
}
