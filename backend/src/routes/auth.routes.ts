import { Router } from 'express';
import * as authController from '../controllers/auth.controller';
import { authenticate } from '../middleware/auth';
import {
  loginRateLimiter,
  otpSendCooldownRateLimiter,
  otpSendEmailRateLimiter,
  otpSendIpRateLimiter,
  otpVerifyEmailRateLimiter,
  otpVerifyIpRateLimiter,
  refreshRateLimiter,
  registerRateLimiter,
  resetPasswordRateLimiter,
  twoFactorManageRateLimiter,
  twoFactorSetupRateLimiter,
  twoFactorVerifyRateLimiter,
} from '../middleware/rateLimit';
import { validate } from '../middleware/validate';
import { asyncHandler } from '../utils/asyncHandler';
import {
  enableTwoFactorSchema,
  loginSchema,
  registerSchema,
  resendEmailVerificationSchema,
  resendOtpSchema,
  resetPasswordSchema,
  sendOtpSchema,
  twoFactorPasswordCodeSchema,
  twoFactorSetupSchema,
  updateProfileSchema,
  verifyEmailSchema,
  verifyOtpSchema,
  verifyTwoFactorSchema,
} from './auth.schemas';

export const authRouter = Router();

authRouter.post(
  '/register',
  registerRateLimiter,
  validate({ body: registerSchema }),
  asyncHandler(authController.register),
);

authRouter.post(
  '/login',
  loginRateLimiter,
  validate({ body: loginSchema }),
  asyncHandler(authController.login),
);

authRouter.post(
  '/verify-email',
  otpVerifyIpRateLimiter,
  otpVerifyEmailRateLimiter,
  validate({ body: verifyEmailSchema }),
  asyncHandler(authController.verifyEmail),
);

authRouter.post(
  '/resend-email-verification',
  otpSendCooldownRateLimiter,
  otpSendIpRateLimiter,
  otpSendEmailRateLimiter,
  validate({ body: resendEmailVerificationSchema }),
  asyncHandler(authController.resendEmailVerification),
);

authRouter.post('/refresh', refreshRateLimiter, asyncHandler(authController.refresh));

authRouter.post('/logout', refreshRateLimiter, asyncHandler(authController.logout));

authRouter.post(
  '/forgot-password/send-otp',
  otpSendCooldownRateLimiter,
  otpSendIpRateLimiter,
  otpSendEmailRateLimiter,
  validate({ body: sendOtpSchema }),
  asyncHandler(authController.sendOtp),
);

authRouter.post(
  '/forgot-password/resend-otp',
  otpSendCooldownRateLimiter,
  otpSendIpRateLimiter,
  otpSendEmailRateLimiter,
  validate({ body: resendOtpSchema }),
  asyncHandler(authController.resendOtp),
);

authRouter.post(
  '/forgot-password/verify-otp',
  otpVerifyIpRateLimiter,
  otpVerifyEmailRateLimiter,
  validate({ body: verifyOtpSchema }),
  asyncHandler(authController.verifyOtp),
);

authRouter.post(
  '/forgot-password/reset',
  resetPasswordRateLimiter,
  validate({ body: resetPasswordSchema }),
  asyncHandler(authController.resetPassword),
);

authRouter.post(
  '/2fa/verify',
  twoFactorVerifyRateLimiter,
  validate({ body: verifyTwoFactorSchema }),
  asyncHandler(authController.verifyTwoFactor),
);

authRouter.get(
  '/2fa/status',
  authenticate,
  asyncHandler(authController.getTwoFactorStatus),
);

authRouter.post(
  '/2fa/setup',
  authenticate,
  twoFactorSetupRateLimiter,
  validate({ body: twoFactorSetupSchema }),
  asyncHandler(authController.setupTwoFactor),
);

authRouter.post(
  '/2fa/enable',
  authenticate,
  twoFactorSetupRateLimiter,
  validate({ body: enableTwoFactorSchema }),
  asyncHandler(authController.enableTwoFactor),
);

authRouter.post(
  '/2fa/disable',
  authenticate,
  twoFactorManageRateLimiter,
  validate({ body: twoFactorPasswordCodeSchema }),
  asyncHandler(authController.disableTwoFactor),
);

authRouter.post(
  '/2fa/backup-codes/regenerate',
  authenticate,
  twoFactorManageRateLimiter,
  validate({ body: twoFactorPasswordCodeSchema }),
  asyncHandler(authController.regenerateBackupCodes),
);

authRouter.get('/me', authenticate, asyncHandler(authController.me));

authRouter.patch(
  '/profile',
  authenticate,
  validate({ body: updateProfileSchema }),
  asyncHandler(authController.updateProfile),
);
