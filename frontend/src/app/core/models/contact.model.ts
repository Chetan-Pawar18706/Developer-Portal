export interface SubmitContactRequest {
  name: string;
  email: string;
  subject: string;
  message: string;
  website?: string;
}

export interface ContactReceipt {
  id: string | null;
}

export const CONTACT_STATUSES = ['new', 'read', 'resolved'] as const;
export type ContactStatus = (typeof CONTACT_STATUSES)[number];

export interface AdminContactMessage {
  id: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  status: ContactStatus;
  ip: string;
  userAgent: string;
  createdAt: string;
  updatedAt: string;
}

export interface ContactListQuery {
  page: number;
  limit: number;
  sortBy: 'createdAt' | 'name' | 'status';
  sortOrder: 'asc' | 'desc';
  status?: ContactStatus;
}
