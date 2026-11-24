import { Router } from 'express';
import * as contactController from '../controllers/contact.controller';
import { allow } from '../middleware/allow';
import { authenticate } from '../middleware/auth';
import { contactRateLimiter } from '../middleware/rateLimit';
import { validate } from '../middleware/validate';
import { asyncHandler } from '../utils/asyncHandler';
import {
  contactIdParamSchema,
  createContactSchema,
  listContactMessagesQuerySchema,
  updateContactStatusSchema,
} from './contact.schemas';

export const contactRouter = Router();

contactRouter.post(
  '/',
  contactRateLimiter,
  validate({ body: createContactSchema }),
  asyncHandler(contactController.submitContact),
);

contactRouter.get(
  '/',
  authenticate,
  allow('admin'),
  validate({ query: listContactMessagesQuerySchema }),
  asyncHandler(contactController.listContactMessages),
);

contactRouter.patch(
  '/:id/status',
  authenticate,
  allow('admin'),
  validate({ params: contactIdParamSchema, body: updateContactStatusSchema }),
  asyncHandler(contactController.updateContactStatus),
);
