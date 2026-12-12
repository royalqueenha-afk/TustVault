import crypto from 'crypto';
import type { Request, Response, NextFunction } from 'express';

export interface RequestWithContext extends Request {
  requestId?: string;
}

export function requestIdMiddleware(
  req: RequestWithContext,
  res: Response,
  next: NextFunction,
): void {
  const requestId = crypto.randomUUID();
  req.requestId = requestId;
  res.setHeader('X-Request-Id', requestId);
  next();
}
