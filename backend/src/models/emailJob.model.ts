import { Schema, model, type HydratedDocument, type Model } from 'mongoose';

export const EMAIL_JOB_STATUSES = ['pending', 'processing', 'sent', 'failed'] as const;
export type EmailJobStatus = (typeof EMAIL_JOB_STATUSES)[number];

export interface EmailJobAttributes {
  to: string;
  subject: string;
  text: string;
  html: string;
  status: EmailJobStatus;
  attempts: number;
  maxAttempts: number;
  nextAttemptAt: Date;
  lastError: string | null;
  sentAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export type EmailJobDocument = HydratedDocument<EmailJobAttributes>;
export type EmailJobModel = Model<EmailJobAttributes>;

const emailJobSchema = new Schema<EmailJobAttributes, EmailJobModel>(
  {
    to: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      maxlength: 320,
    },
    subject: {
      type: String,
      required: true,
      maxlength: 300,
    },
    text: {
      type: String,
      required: true,
      maxlength: 100_000,
    },
    html: {
      type: String,
      required: true,
      maxlength: 500_000,
    },
    status: {
      type: String,
      enum: EMAIL_JOB_STATUSES,
      default: 'pending',
      required: true,
    },
    attempts: {
      type: Number,
      default: 0,
      min: 0,
    },
    maxAttempts: {
      type: Number,
      default: 5,
      min: 1,
    },
    nextAttemptAt: {
      type: Date,
      default: Date.now,
      required: true,
    },
    lastError: {
      type: String,
      default: null,
      maxlength: 2000,
    },
    sentAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true },
);

emailJobSchema.index({ status: 1, nextAttemptAt: 1, createdAt: 1 });
emailJobSchema.index({ status: 1, updatedAt: 1 });

export const EmailJob = model<EmailJobAttributes, EmailJobModel>('EmailJob', emailJobSchema);
