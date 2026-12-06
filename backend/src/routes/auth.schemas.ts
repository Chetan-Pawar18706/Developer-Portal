import { z } from 'zod';

const emailSchema = z.string().trim().toLowerCase().email();

export const registerSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: emailSchema,
  password: z.string().min(8).max(128),
});

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1),
});

export const sendOtpSchema = z.object({
  email: emailSchema,
});

export const resendOtpSchema = sendOtpSchema;

export const verifyOtpSchema = z.object({
  email: emailSchema,
  otp: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Verification code must be exactly 6 digits'),
});

export const resetPasswordSchema = z.object({
  resetToken: z.string().min(32),
  password: z.string().min(8).max(128),
});

export const verifyEmailSchema = verifyOtpSchema;
export const resendEmailVerificationSchema = sendOtpSchema;

const totpCodeSchema = z
  .string()
  .trim()
  .regex(/^\d{6}$/, 'Authentication code must be exactly 6 digits');

const secondFactorCodeSchema = z
  .string()
  .trim()
  .min(6)
  .max(32)
  .regex(/^[a-z0-9-]+$/i, 'Invalid authentication code');

export const twoFactorSetupSchema = z.object({
  reset: z.boolean().optional().default(false),
});

export const enableTwoFactorSchema = z.object({
  code: totpCodeSchema,
});

export const verifyTwoFactorSchema = z.object({
  challengeToken: z.string().min(32),
  method: z.enum(['totp', 'backup_code']).default('totp'),
  code: secondFactorCodeSchema,
});

export const twoFactorPasswordCodeSchema = z.object({
  password: z.string().min(1),
  code: secondFactorCodeSchema,
});

export { updateProfileSchema } from './user.schemas';
export type { UpdateProfileInput } from './user.schemas';

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type SendOtpInput = z.infer<typeof sendOtpSchema>;
export type ResendOtpInput = z.infer<typeof resendOtpSchema>;
export type VerifyOtpInput = z.infer<typeof verifyOtpSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
export type VerifyEmailInput = z.infer<typeof verifyEmailSchema>;
export type ResendEmailVerificationInput = z.infer<typeof resendEmailVerificationSchema>;
export type TwoFactorSetupInput = z.infer<typeof twoFactorSetupSchema>;
export type EnableTwoFactorInput = z.infer<typeof enableTwoFactorSchema>;
export type VerifyTwoFactorInput = z.infer<typeof verifyTwoFactorSchema>;
export type TwoFactorPasswordCodeInput = z.infer<typeof twoFactorPasswordCodeSchema>;
