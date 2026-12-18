import { Router } from 'express';
import { AuthenticatedRequest, requireAuth } from '../middleware/authMiddleware';
import { authService } from '../services/auth/authService';
import { RegisterSchema, SendOtpSchema, VerifyOtpSchema } from '../validators/schemas';

export const authRouter = Router();

authRouter.post('/send-otp', async (req, res, next) => {
  try {
    const body = SendOtpSchema.parse(req.body);
    const result = await authService.sendOtp(body);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/verify-otp', async (req, res, next) => {
  try {
    const body = VerifyOtpSchema.parse(req.body);
    const result = await authService.verifyOtpAndLogin(body);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/register', async (req, res, next) => {
  try {
    const body = RegisterSchema.parse(req.body);
    const result = await authService.registerWithOtp(body);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/logout', requireAuth, (_req, res) => {
  res.json({ success: true, data: { loggedOut: true } });
});

authRouter.get('/me', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const user = await authService.getProfile(req.user!.userId);
    res.json({ success: true, data: user });
  } catch (err) {
    next(err);
  }
});
