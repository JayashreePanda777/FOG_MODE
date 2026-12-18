import { Router } from 'express';
import { AuthenticatedRequest, requireAuth } from '../middleware/authMiddleware';
import { notificationService } from '../services/notification/notificationService';
import { notFound } from '../utils/errors';

export const notificationRouter = Router();

notificationRouter.use(requireAuth);

notificationRouter.get('/', async (req: AuthenticatedRequest, res, next) => {
  try {
    const list = await notificationService.listForUser(req.user!.userId);
    res.json({ success: true, data: list });
  } catch (err) {
    next(err);
  }
});

notificationRouter.patch('/read-all', async (req: AuthenticatedRequest, res, next) => {
  try {
    const count = await notificationService.markAllRead(req.user!.userId);
    res.json({ success: true, data: { updatedCount: count } });
  } catch (err) {
    next(err);
  }
});

notificationRouter.patch('/:notificationId/read', async (req: AuthenticatedRequest, res, next) => {
  try {
    const updated = await notificationService.markRead(
      req.user!.userId,
      String(req.params.notificationId),
    );
    if (!updated) throw notFound('Notification not found', 'NOTIFICATION_NOT_FOUND');
    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
});
