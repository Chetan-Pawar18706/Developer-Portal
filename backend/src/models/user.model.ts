import bcrypt from 'bcryptjs';
import { Schema, model, type HydratedDocument, type Model } from 'mongoose';

export const USER_ROLES = ['admin', 'pm', 'developer', 'client'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const USER_THEMES = ['light', 'dark'] as const;
export type UserTheme = (typeof USER_THEMES)[number];

export interface NotificationPreferences {
  emailOnAssignment: boolean;
  emailOnMention: boolean;
  emailOnStatusChange: boolean;
  emailOnReminder: boolean;
}

export interface UserAttributes {
  name: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  avatar: string | null;
  avatarStoragePath: string | null;
  avatarMimeType: string | null;
  jobTitle: string | null;
  company: string | null;
  location: string | null;
  bio: string | null;
  skills: string[];
  website: string | null;
  github: string | null;
  linkedin: string | null;
  isActive: boolean;
  emailVerified: boolean;
  notificationPrefs: NotificationPreferences;
  theme: UserTheme;
  refreshTokenHash: string | null;
  refreshTokenHashes: string[];
  twoFactorEnabled: boolean;
  twoFactorSecret: string | null;
  twoFactorPendingSecret: string | null;
  twoFactorPendingExpiresAt: Date | null;
  backupCodes: string[];
  backupCodesGeneratedAt: Date | null;
  twoFactorChallengeHash: string | null;
  twoFactorChallengeExpiresAt: Date | null;
  twoFactorChallengeAttempts: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface UserMethods {
  comparePassword(candidatePassword: string): Promise<boolean>;
}

export type UserDocument = HydratedDocument<UserAttributes, UserMethods>;
export type UserModel = Model<UserAttributes, Record<string, never>, UserMethods>;

const notificationPreferencesSchema = new Schema<NotificationPreferences>(
  {
    emailOnAssignment: { type: Boolean, default: true },
    emailOnMention: { type: Boolean, default: true },
    emailOnStatusChange: { type: Boolean, default: true },
    emailOnReminder: { type: Boolean, default: true },
  },
  { _id: false },
);

const userSchema = new Schema<UserAttributes, UserModel, UserMethods>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 80,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    passwordHash: {
      type: String,
      required: true,
      select: false,
    },
    role: {
      type: String,
      enum: USER_ROLES,
      default: 'client',
      required: true,
    },
    avatar: {
      type: String,
      default: null,
      maxlength: 2048,
    },
    avatarStoragePath: {
      type: String,
      default: null,
      select: false,
      maxlength: 1000,
    },
    avatarMimeType: {
      type: String,
      default: null,
      select: false,
      maxlength: 100,
    },
    jobTitle: {
      type: String,
      default: null,
      trim: true,
      maxlength: 120,
    },
    company: {
      type: String,
      default: null,
      trim: true,
      maxlength: 120,
    },
    location: {
      type: String,
      default: null,
      trim: true,
      maxlength: 120,
    },
    bio: {
      type: String,
      default: null,
      trim: true,
      maxlength: 1000,
    },
    skills: {
      type: [String],
      default: [],
    },
    website: {
      type: String,
      default: null,
      trim: true,
      maxlength: 2048,
    },
    github: {
      type: String,
      default: null,
      trim: true,
      maxlength: 200,
    },
    linkedin: {
      type: String,
      default: null,
      trim: true,
      maxlength: 200,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    emailVerified: {
      type: Boolean,
      default: true,
    },
    notificationPrefs: {
      type: notificationPreferencesSchema,
      default: () => ({
        emailOnAssignment: true,
        emailOnMention: true,
        emailOnStatusChange: true,
        emailOnReminder: true,
      }),
    },
    theme: {
      type: String,
      enum: USER_THEMES,
      default: 'light',
      required: true,
    },
    refreshTokenHash: {
      type: String,
      default: null,
      select: false,
    },
    refreshTokenHashes: {
      type: [String],
      default: [],
      select: false,
    },
    twoFactorEnabled: {
      type: Boolean,
      default: false,
    },
    twoFactorSecret: {
      type: String,
      default: null,
      select: false,
    },
    twoFactorPendingSecret: {
      type: String,
      default: null,
      select: false,
    },
    twoFactorPendingExpiresAt: {
      type: Date,
      default: null,
      select: false,
    },
    backupCodes: {
      type: [String],
      default: [],
      select: false,
    },
    backupCodesGeneratedAt: {
      type: Date,
      default: null,
      select: false,
    },
    twoFactorChallengeHash: {
      type: String,
      default: null,
      select: false,
    },
    twoFactorChallengeExpiresAt: {
      type: Date,
      default: null,
      select: false,
    },
    twoFactorChallengeAttempts: {
      type: Number,
      default: 0,
      select: false,
    },
  },
  { timestamps: true },
);

userSchema.methods.comparePassword = function comparePassword(
  candidatePassword: string,
): Promise<boolean> {
  return bcrypt.compare(candidatePassword, this.passwordHash);
};

export function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 12);
}

export const User = model<UserAttributes, UserModel>('User', userSchema);
