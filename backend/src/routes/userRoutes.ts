import { Router } from 'express';
import { AuthenticatedRequest, requireAuth } from '../middleware/authMiddleware';
import { authService } from '../services/auth/authService';
import { UpdateProfileSchema } from '../validators/schemas';

export const userRouter = Router();

userRouter.use(requireAuth);

userRouter.get('/profile', async (req: AuthenticatedRequest, res, next) => {
  try {
    const user = await authService.getProfile(req.user!.userId);
    res.json({ success: true, data: user });
  } catch (err) {
    next(err);
  }
});

userRouter.put('/profile', async (req: AuthenticatedRequest, res, next) => {
  try {
    const body = UpdateProfileSchema.parse(req.body);
    const updated = await authService.updateProfile(req.user!.userId, body);
    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
});
