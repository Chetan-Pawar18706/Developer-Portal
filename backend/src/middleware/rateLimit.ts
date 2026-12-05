import type { Request, RequestHandler } from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { env } from '../config/env';

type LimitScope = 'ip' | 'user';

interface RateLimitInput {
  limit: number;
  message: string;
  scope?: LimitScope;
}

function buildOptions({ limit, message, scope = 'ip' }: RateLimitInput) {
  return {
    windowMs: 15 * 60 * 1000,
    limit: env.NODE_ENV === 'test' ? 10000 : limit,
    standardHeaders: 'draft-8' as const,
    legacyHeaders: false,
    message: {
      success: false,
      data: null,
      message,
    },
    keyGenerator: (req: Request): string => {
      if (scope === 'user' && req.user?.id) {
        return `user:${req.user.id}`;
      }

      return `ip:${ipKeyGenerator(req.ip ?? '')}`;
    },
  };
}

export const apiRateLimiter = rateLimit(
  buildOptions({ limit: 1000, message: 'Too many requests, please try again later' }),
);

export const registerRateLimiter = rateLimit(
  buildOptions({ limit: 20, message: 'Too many registration attempts, please try again later' }),
);

export const loginRateLimiter = rateLimit(
  buildOptions({ limit: 20, message: 'Too many authentication attempts, please try again later' }),
);

function otpEmailKey(req: Request): string {
  const email =
    typeof req.body === 'object' && req.body !== null
      ? (req.body as { email?: unknown }).email
      : undefined;

  if (typeof email === 'string' && email.trim().length > 0) {
    return `email:${email.trim().toLowerCase()}`;
  }

  return `ip:${ipKeyGenerator(req.ip ?? '')}`;
}

export const otpSendCooldownRateLimiter = rateLimit({
  ...buildOptions({
    limit: 1,
    message: 'Please wait 60 seconds before requesting another verification code',
  }),
  windowMs: 60 * 1000,
  keyGenerator: otpEmailKey,
});

export const otpSendIpRateLimiter = rateLimit(
  buildOptions({ limit: 10, message: 'Too many verification code requests, please try again later' }),
);

export const otpSendEmailRateLimiter = rateLimit({
  ...buildOptions({
    limit: 5,
    message: 'Too many verification code requests for this email, please try again later',
  }),
  keyGenerator: otpEmailKey,
});

export const otpVerifyIpRateLimiter = rateLimit(
  buildOptions({ limit: 20, message: 'Too many verification attempts, please try again later' }),
);

export const otpVerifyEmailRateLimiter = rateLimit({
  ...buildOptions({
    limit: 10,
    message: 'Too many verification attempts for this email, please try again later',
  }),
  keyGenerator: otpEmailKey,
});

export const resetPasswordRateLimiter = rateLimit(
  buildOptions({ limit: 20, message: 'Too many password reset attempts, please try again later' }),
);

export const twoFactorSetupRateLimiter = rateLimit(
  buildOptions({
    limit: 20,
    message: 'Too many two-factor setup attempts, please try again later',
    scope: 'user',
  }),
);

export const twoFactorVerifyRateLimiter = rateLimit(
  buildOptions({ limit: 20, message: 'Too many two-factor attempts, please try again later' }),
);

export const twoFactorManageRateLimiter = rateLimit(
  buildOptions({
    limit: 20,
    message: 'Too many two-factor changes, please try again later',
    scope: 'user',
  }),
);

export const refreshRateLimiter = rateLimit(
  buildOptions({ limit: 60, message: 'Too many token refresh attempts, please try again later' }),
);

export const uploadRateLimiter = rateLimit(
  buildOptions({
    limit: 60,
    message: 'Too many file uploads, please try again later',
    scope: 'user',
  }),
);

export const searchRateLimiter = rateLimit(
  buildOptions({
    limit: 120,
    message: 'Too many search requests, please try again later',
    scope: 'user',
  }),
);

/**
 * Public contact form limiter. Unlike the shared limiters, this one is enforced in
 * tests too so the 429 path is covered by an automated regression test.
 */
export function createStrictRateLimiter(limit: number, message: string): RequestHandler {
  return rateLimit({
    ...buildOptions({ limit, message }),
    limit,
  });
}

export const contactRateLimiter = createStrictRateLimiter(
  5,
  'Too many contact messages, please try again later',
);
