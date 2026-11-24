import { Schema, model, type HydratedDocument, type Model } from 'mongoose';

export const CONTACT_STATUSES = ['new', 'read', 'resolved'] as const;
export type ContactStatus = (typeof CONTACT_STATUSES)[number];

export interface ContactMessageAttributes {
  name: string;
  email: string;
  subject: string;
  message: string;
  status: ContactStatus;
  ip: string;
  userAgent: string;
  createdAt: Date;
  updatedAt: Date;
}

export type ContactMessageDocument = HydratedDocument<ContactMessageAttributes>;
export type ContactMessageModel = Model<ContactMessageAttributes>;

const contactMessageSchema = new Schema<ContactMessageAttributes, ContactMessageModel>(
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
      trim: true,
      lowercase: true,
      maxlength: 254,
    },
    subject: {
      type: String,
      required: true,
      trim: true,
      minlength: 3,
      maxlength: 150,
    },
    message: {
      type: String,
      required: true,
      trim: true,
      minlength: 10,
      maxlength: 2000,
    },
    status: {
      type: String,
      enum: CONTACT_STATUSES,
      required: true,
      default: 'new',
    },
    ip: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    userAgent: {
      type: String,
      required: true,
      trim: true,
      maxlength: 500,
    },
  },
  { timestamps: true },
);

contactMessageSchema.index({ status: 1, createdAt: -1 });

export const ContactMessage = model<ContactMessageAttributes, ContactMessageModel>(
  'ContactMessage',
  contactMessageSchema,
);
