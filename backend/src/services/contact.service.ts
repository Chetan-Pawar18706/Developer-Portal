import type { QueryFilter } from 'mongoose';
import sanitizeHtml from 'sanitize-html';
import { env } from '../config/env';
import {
  ContactMessage,
  type ContactMessageAttributes,
  type ContactMessageDocument,
  type ContactStatus,
} from '../models/contact.model';
import type {
  CreateContactInput,
  ListContactMessagesQuery,
  UpdateContactStatusInput,
} from '../routes/contact.schemas';
import { ApiError } from '../utils/ApiError';
import * as emailService from './email.service';

export interface ContactRequestMeta {
  ip: string;
  userAgent: string;
}

export interface PublicContactMessage {
  id: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  status: ContactStatus;
  createdAt: Date;
  updatedAt: Date;
}

export interface AdminContactMessage extends PublicContactMessage {
  ip: string;
  userAgent: string;
}

export interface ContactListResult {
  data: AdminContactMessage[];
  total: number;
  page: number;
  limit: number;
}

export interface SubmitContactResult {
  message: PublicContactMessage | null;
}

function sanitizeText(value: string, label: string): string {
  const sanitized = sanitizeHtml(value, {
    allowedTags: [],
    allowedAttributes: {},
    disallowedTagsMode: 'discard',
  }).trim();

  if (sanitized.length === 0) {
    throw new ApiError(422, `${label} cannot be empty after sanitization`);
  }

  return sanitized;
}

function toPublic(message: ContactMessageDocument): PublicContactMessage {
  return {
    id: message.id,
    name: message.name,
    email: message.email,
    subject: message.subject,
    message: message.message,
    status: message.status,
    createdAt: message.createdAt,
    updatedAt: message.updatedAt,
  };
}

function toAdmin(message: ContactMessageDocument): AdminContactMessage {
  return {
    ...toPublic(message),
    ip: message.ip,
    userAgent: message.userAgent,
  };
}

async function sendContactEmails(message: PublicContactMessage): Promise<void> {
  const results = await Promise.allSettled([
    emailService.sendNotificationEmail({
      to: env.CONTACT_RECEIVER_EMAIL,
      subject: `New contact message: ${message.subject}`,
      title: 'New website enquiry',
      message: `${message.name} (${message.email}) wrote:\n\n${message.message}`,
      link: `${env.CLIENT_URL}/admin/contact-messages`,
    }),
    emailService.sendNotificationEmail({
      to: message.email,
      subject: 'We received your message',
      title: 'Thanks for contacting us',
      message: `${message.name}, your message about “${message.subject}” has reached our team. We will reply to ${message.email} soon.`,
      link: `${env.CLIENT_URL}/about`,
    }),
  ]);

  for (const result of results) {
    if (result.status === 'rejected') {
      // The message is already persisted; email delivery must never roll it back.
      console.error('Contact email delivery failed:', result.reason);
    }
  }
}

export async function submitContact(
  input: CreateContactInput,
  meta: ContactRequestMeta,
): Promise<SubmitContactResult> {
  if (input.website?.trim()) {
    // Silently accept honeypot submissions without storing or emailing them.
    return { message: null };
  }

  const message = await ContactMessage.create({
    name: sanitizeText(input.name, 'Name'),
    email: input.email.trim().toLowerCase(),
    subject: sanitizeText(input.subject, 'Subject'),
    message: sanitizeText(input.message, 'Message'),
    status: 'new',
    ip: meta.ip.trim() || 'unknown',
    userAgent: meta.userAgent.trim() || 'unknown',
  });

  const publicMessage = toPublic(message);
  await sendContactEmails(publicMessage);

  return { message: publicMessage };
}

export async function listContactMessages(
  query: ListContactMessagesQuery,
): Promise<ContactListResult> {
  const filter: QueryFilter<ContactMessageAttributes> = query.status
    ? { status: query.status }
    : {};
  const sort: Record<string, 1 | -1> = {
    [query.sortBy]: query.sortOrder === 'asc' ? 1 : -1,
  };
  const skip = (query.page - 1) * query.limit;

  const [messages, total] = await Promise.all([
    ContactMessage.find(filter).sort(sort).skip(skip).limit(query.limit),
    ContactMessage.countDocuments(filter),
  ]);

  return {
    data: messages.map(toAdmin),
    total,
    page: query.page,
    limit: query.limit,
  };
}

export async function updateContactStatus(
  id: string,
  input: UpdateContactStatusInput,
): Promise<AdminContactMessage> {
  const message = await ContactMessage.findByIdAndUpdate(
    id,
    { status: input.status },
    { returnDocument: 'after', runValidators: true },
  );

  if (!message) {
    throw new ApiError(404, 'Contact message not found');
  }

  return toAdmin(message);
}
