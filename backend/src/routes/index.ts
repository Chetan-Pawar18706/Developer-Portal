import { Router } from 'express';
import { authRouter } from './auth.routes';
import { commentRouter } from './comment.routes';
import { contactRouter } from './contact.routes';
import { dashboardRouter } from './dashboard.routes';
import { fileRouter } from './file.routes';
import { healthRouter } from './health.routes';
import { issueRouter } from './issue.routes';
import { notificationRouter } from './notification.routes';
import { projectRouter } from './project.routes';
import { reportRouter } from './report.routes';
import { requirementRouter } from './requirement.routes';
import { searchQuerySchema } from './search.schemas';
import { search } from '../controllers/search.controller';
import { authenticate } from '../middleware/auth';
import { searchRateLimiter } from '../middleware/rateLimit';
import { validate } from '../middleware/validate';
import { asyncHandler } from '../utils/asyncHandler';
import { taskRouter } from './task.routes';
import { userRouter } from './user.routes';

export const apiRouter = Router();

apiRouter.use('/health', healthRouter);
apiRouter.use('/auth', authRouter);
apiRouter.use('/comments', commentRouter);
apiRouter.use('/contact', contactRouter);
apiRouter.use('/dashboard', dashboardRouter);
apiRouter.use('/files', fileRouter);
apiRouter.use('/issues', issueRouter);
apiRouter.use('/notifications', notificationRouter);
apiRouter.use('/projects', projectRouter);
apiRouter.use('/reports', reportRouter);
apiRouter.use('/requirements', requirementRouter);
apiRouter.get(
  '/search',
  authenticate,
  searchRateLimiter,
  validate({ query: searchQuerySchema }),
  asyncHandler(search),
);
apiRouter.use('/tasks', taskRouter);
apiRouter.use('/users', userRouter);
