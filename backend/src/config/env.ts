import 'dotenv/config';
import { z } from 'zod';

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(5000),
    MONGO_URI: z.string().min(1, 'MONGO_URI is required'),
    JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
    JWT_REFRESH_SECRET: z
      .string()
      .min(32, 'JWT_REFRESH_SECRET must be at least 32 characters'),
    JWT_RESET_SECRET: z.string().min(32, 'JWT_RESET_SECRET must be at least 32 characters'),
    TOTP_ENCRYPTION_KEY: z
      .string()
      .regex(/^[a-f\d]{64}$/i, 'TOTP_ENCRYPTION_KEY must be 64 hex characters'),
    TOTP_ISSUER: z.string().trim().min(1).max(60).default('DevPortal'),
    CLIENT_URL: z.string().url('CLIENT_URL must be a valid URL'),
    TRUST_PROXY: z.coerce.number().int().nonnegative().default(1),
    MAIL_PROVIDER: z.enum(['smtp', 'ethereal']).default('smtp'),
    SMTP_HOST: z.string().min(1).default('smtp.example.com'),
    SMTP_PORT: z.coerce.number().int().positive().default(587),
    SMTP_USER: z.string().min(1).default('your-smtp-user'),
    SMTP_PASS: z.string().min(1).default('your-smtp-password'),
    SMTP_FROM: z
      .string()
      .min(1)
      .default('"DevPortal" <no-reply@developer-portal.local>'),
    CONTACT_RECEIVER_EMAIL: z.string().email().default('chetanpawar8125@gmail.com'),
    EMAIL_WORKER_INTERVAL_MS: z.coerce.number().int().positive().default(15_000),
  })
  .superRefine((value, context) => {
    if (value.NODE_ENV !== 'production') {
      return;
    }

    const placeholderSecrets = [
      ['JWT_SECRET', value.JWT_SECRET],
      ['JWT_REFRESH_SECRET', value.JWT_REFRESH_SECRET],
      ['JWT_RESET_SECRET', value.JWT_RESET_SECRET],
    ] as const;

    for (const [key, secret] of placeholderSecrets) {
      if (/change[-_ ]?me|replace[-_ ]?me|example|test[-_ ]?secret/i.test(secret)) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: [key],
          message: `${key} still contains a placeholder value`,
        });
      }
    }

    if (new Set(placeholderSecrets.map(([, secret]) => secret)).size !== placeholderSecrets.length) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['JWT_SECRET'],
        message: 'JWT secrets must be different from each other',
      });
    }

    if (/^0{64}$/.test(value.TOTP_ENCRYPTION_KEY) || /^([a-f\d])\1{63}$/i.test(value.TOTP_ENCRYPTION_KEY)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['TOTP_ENCRYPTION_KEY'],
        message: 'TOTP_ENCRYPTION_KEY must not be a placeholder or repeated value',
      });
    }

    if (
      value.MAIL_PROVIDER === 'smtp' &&
      (/your-smtp|example\.com/i.test(value.SMTP_HOST) ||
        /your-smtp|change[-_ ]?me/i.test(value.SMTP_USER) ||
        /your-smtp|change[-_ ]?me/i.test(value.SMTP_PASS))
    ) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['SMTP_HOST'],
        message: 'SMTP settings still contain placeholder values',
      });
    }
  });

export type Env = z.infer<typeof envSchema>;

export function validateEnvironment(input: NodeJS.ProcessEnv = process.env): Env {
  const parsed = envSchema.safeParse(input);

  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');
    console.error(`Invalid environment configuration:\n${details}`);
    process.exit(1);
  }

  return parsed.data;
}

export const env: Env = validateEnvironment();
