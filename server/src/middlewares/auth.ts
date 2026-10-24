import type { RequestHandler } from 'express';
import type { AuthService } from '../services/auth.js';
import type { User } from '../types/tourism.js';
import { HttpError } from '../utils/errors.js';
declare module 'express-serve-static-core' {
  interface Request {
    actor?: User;
  }
}
export const authenticated =
  (auth: AuthService): RequestHandler =>
  async (req, _res, next) => {
    try {
      req.actor = await auth.authenticate(req.get('authorization'));
      next();
    } catch (error) {
      next(error);
    }
  };
export const administrator: RequestHandler = (req, _res, next) => {
  if (!req.actor || req.actor.role === 'tourist') return next(new HttpError(403, '需要管理员权限'));
  next();
};
export const systemAdministrator: RequestHandler = (req, _res, next) => {
  if (req.actor?.role !== 'system_admin') return next(new HttpError(403, '需要系统管理员权限'));
  next();
};
