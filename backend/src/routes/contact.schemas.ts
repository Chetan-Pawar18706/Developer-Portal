import { z } from 'zod';
import { CONTACT_STATUSES } from '../models/contact.model';

const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid identifier');

export const createContactSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().max(254),
  subject: z.string().trim().min(3).max(150),
  message: z.string().trim().min(10).max(2000),
  // Honeypot: real users never see this field, bots usually fill it.
  website: z.string().trim().max(200).optional(),
});

export const listContactMessagesQuerySchema = z.object({
  status: z.enum(CONTACT_STATUSES).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  sortBy: z.enum(['createdAt', 'name', 'status']).default('createdAt'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});

export const contactIdParamSchema = z.object({
  id: objectIdSchema,
});

export const updateContactStatusSchema = z.object({
  status: z.enum(CONTACT_STATUSES),
});

export type CreateContactInput = z.infer<typeof createContactSchema>;
export type ListContactMessagesQuery = z.infer<typeof listContactMessagesQuerySchema>;
export type UpdateContactStatusInput = z.infer<typeof updateContactStatusSchema>;
