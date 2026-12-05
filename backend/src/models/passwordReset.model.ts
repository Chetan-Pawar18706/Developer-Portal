import { Schema, Types, model, type HydratedDocument, type Model } from 'mongoose';

export interface PasswordResetAttributes {
  userId: Types.ObjectId;
  email: string;
  otpHash: string;
  expiresAt: Date;
  attempts: number;
  lastSentAt: Date;
  createdAt: Date;
}

export type PasswordResetDocument = HydratedDocument<PasswordResetAttributes>;
export type PasswordResetModel = Model<PasswordResetAttributes>;

const passwordResetSchema = new Schema<PasswordResetAttributes, PasswordResetModel>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    otpHash: {
      type: String,
      required: true,
      select: false,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    attempts: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
    },
    lastSentAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

// MongoDB removes the document when the OTP expires. The service still checks
// expiresAt explicitly because MongoDB's TTL monitor runs about once per minute.
passwordResetSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
passwordResetSchema.index({ email: 1 }, { unique: true });

export const PasswordReset = model<PasswordResetAttributes, PasswordResetModel>(
  'PasswordReset',
  passwordResetSchema,
);
