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
} from '../middleware/rateLimit';
import { validate } from '../middleware/validate';
import { asyncHandler } from '../utils/asyncHandler';
import {
  loginSchema,
  registerSchema,
  resendOtpSchema,
  resetPasswordSchema,
  sendOtpSchema,
  updateProfileSchema,
  verifyOtpSchema,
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

authRouter.get('/me', authenticate, asyncHandler(authController.me));

authRouter.patch(
  '/profile',
  authenticate,
  validate({ body: updateProfileSchema }),
  asyncHandler(authController.updateProfile),
);
