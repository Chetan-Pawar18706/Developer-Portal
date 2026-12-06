import { Schema, Types, model, type HydratedDocument, type Model } from 'mongoose';

export interface EmailVerificationAttributes {
  user: Types.ObjectId;
  email: string;
  otpHash: string;
  expiresAt: Date;
  attempts: number;
  lastSentAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

export type EmailVerificationDocument = HydratedDocument<EmailVerificationAttributes>;
export type EmailVerificationModel = Model<EmailVerificationAttributes>;

const emailVerificationSchema = new Schema<
  EmailVerificationAttributes,
  EmailVerificationModel
>(
  {
    user: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
      index: true,
    },
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      unique: true,
      index: true,
    },
    otpHash: {
      type: String,
      required: true,
      select: false,
    },
    expiresAt: {
      type: Date,
      required: true,
      index: { expires: 0 },
    },
    attempts: {
      type: Number,
      default: 0,
      min: 0,
    },
    lastSentAt: {
      type: Date,
      required: true,
    },
  },
  { timestamps: true },
);

export const EmailVerification = model<
  EmailVerificationAttributes,
  EmailVerificationModel
>('EmailVerification', emailVerificationSchema);
