import type { Request, Response } from 'express';
import type {
  CreateContactInput,
  ListContactMessagesQuery,
  UpdateContactStatusInput,
} from '../routes/contact.schemas';
import * as contactService from '../services/contact.service';
import { sendPaginated, sendSuccess } from '../utils/response';

export async function submitContact(req: Request, res: Response): Promise<void> {
  const result = await contactService.submitContact(req.body as CreateContactInput, {
    ip: req.ip ?? 'unknown',
    userAgent: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : '',
  });

  sendSuccess(res, { message: result.message }, 'Thank you. Your message has been received.', 201);
}

export async function listContactMessages(req: Request, res: Response): Promise<void> {
  const result = await contactService.listContactMessages(
    req.query as unknown as ListContactMessagesQuery,
  );

  sendPaginated(
    res,
    result.data,
    result.total,
    result.page,
    result.limit,
    'Contact messages retrieved',
  );
}

export async function updateContactStatus(req: Request, res: Response): Promise<void> {
  const message = await contactService.updateContactStatus(
    req.params.id,
    req.body as UpdateContactStatusInput,
  );

  sendSuccess(res, { message }, 'Contact status updated');
}
