import nodemailer from 'nodemailer';
import { env } from '../config/env';
import { EmailJob } from '../models/emailJob.model';
import {
  EMAIL_LOGO_ATTACHMENT,
  getTransporter,
} from './emailTransport.service';

export interface EmailMessageInput {
  to: string;
  subject: string;
  text: string;
  html: string;
}

const DEFAULT_MAX_ATTEMPTS = 5;
const PROCESSING_TIMEOUT_MS = 10 * 60 * 1000;
const BACKOFF_MS = [60_000, 5 * 60_000, 15 * 60_000, 60 * 60_000] as const;

function backoffForAttempt(attempt: number): number {
  return BACKOFF_MS[Math.min(Math.max(attempt - 1, 0), BACKOFF_MS.length - 1)] ?? 60_000;
}

async function recoverStuckJobs(now: Date): Promise<void> {
  await EmailJob.updateMany(
    {
      status: 'processing',
      updatedAt: { $lt: new Date(now.getTime() - PROCESSING_TIMEOUT_MS) },
    },
    {
      $set: {
        status: 'pending',
        nextAttemptAt: now,
        lastError: 'Processing timed out; re-queued',
      },
    },
  );
}

export async function enqueueEmail(input: EmailMessageInput): Promise<void> {
  await EmailJob.create({
    to: input.to,
    subject: input.subject,
    text: input.text,
    html: input.html,
    status: 'pending',
    attempts: 0,
    maxAttempts: DEFAULT_MAX_ATTEMPTS,
    nextAttemptAt: new Date(),
    lastError: null,
    sentAt: null,
  });
}

export async function processEmailQueue(now = new Date(), batchSize = 20): Promise<number> {
  await recoverStuckJobs(now);
  let processed = 0;

  while (processed < batchSize) {
    const job = await EmailJob.findOneAndUpdate(
      {
        status: 'pending',
        nextAttemptAt: { $lte: now },
      },
      {
        $set: { status: 'processing' },
        $inc: { attempts: 1 },
      },
      {
        returnDocument: 'after',
        sort: { nextAttemptAt: 1, createdAt: 1 },
      },
    );

    if (!job) {
      break;
    }

    try {
      const transporter = await getTransporter();
      const info = await transporter.sendMail({
        from: env.SMTP_FROM,
        to: job.to,
        subject: job.subject,
        text: job.text,
        html: job.html,
        attachments: [EMAIL_LOGO_ATTACHMENT],
      });

      await EmailJob.updateOne(
        { _id: job._id },
        {
          $set: {
            status: 'sent',
            sentAt: new Date(),
            lastError: null,
          },
        },
      );

      if (env.MAIL_PROVIDER === 'ethereal' && env.NODE_ENV !== 'test') {
        const previewUrl = nodemailer.getTestMessageUrl(info);

        if (previewUrl) {
          console.log(`Ethereal email preview: ${previewUrl}`);
        }
      }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Unknown email delivery error';
      const finalAttempt = job.attempts >= job.maxAttempts;

      await EmailJob.updateOne(
        { _id: job._id },
        {
          $set: {
            status: finalAttempt ? 'failed' : 'pending',
            nextAttemptAt: finalAttempt
              ? job.nextAttemptAt
              : new Date(Date.now() + backoffForAttempt(job.attempts)),
            lastError: message.slice(0, 2000),
          },
        },
      );

      if (env.NODE_ENV !== 'test') {
        console.error(
          `Email delivery attempt ${job.attempts}/${job.maxAttempts} failed for ${job.to}:`,
          error,
        );
      }
    }

    processed += 1;
  }

  return processed;
}

export function startEmailWorker(): () => void {
  const timer = setInterval(() => {
    void processEmailQueue().catch((error: unknown) => {
      if (env.NODE_ENV !== 'test') {
        console.error('Email queue worker failed:', error);
      }
    });
  }, env.EMAIL_WORKER_INTERVAL_MS);

  timer.unref?.();

  return () => clearInterval(timer);
}
