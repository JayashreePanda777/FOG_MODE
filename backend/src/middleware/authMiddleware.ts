import { NextFunction, Request, Response } from 'express';
import { verifyAccessToken } from '../services/auth/authService';
import { unauthorized } from '../utils/errors';

export interface AuthenticatedRequest extends Request {
  user?: {
    userId: string;
    e164Mobile: string;
  };
}

export function requireAuth(req: AuthenticatedRequest, _res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return next(unauthorized('Missing Bearer authorization token', 'MISSING_TOKEN'));
  }
  const token = header.slice('Bearer '.length).trim();
  if (!token) {
    return next(unauthorized('Missing Bearer authorization token', 'MISSING_TOKEN'));
  }

  try {
    req.user = verifyAccessToken(token);
    next();
  } catch (err) {
    next(err);
  }
}
