import crypto from 'crypto';
import { and, eq, gt } from 'drizzle-orm';
import type { NextFunction, Request, Response } from 'express';
import { db } from '../../db/index.ts';
import { sessions, users } from '../../db/schema.ts';
import { logAuditEvent } from '../services/auditService.ts';
import type { RequestWithContext } from './requestId.ts';

export const SESSION_COOKIE_NAME = 'tv_session';
export const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

export interface AuthenticatedUser {
  id: string;
  fullName: string;
  email: string;
  role: 'USER' | 'ADMIN';
  createdAt: Date;
  updatedAt: Date;
}

export interface AuthRequest extends RequestWithContext {
  user?: AuthenticatedUser;
  sessionTokenHash?: string;
}

export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

export function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function setSessionCookie(res: Response, rawToken: string): void {
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  const cookieParts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(rawToken)}`,
    'Path=/',
    'HttpOnly',
    'Secure',
    'SameSite=None',
    'Partitioned',
    `Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`,
    `Expires=${expiresAt.toUTCString()}`,
  ];
  res.setHeader('Set-Cookie', cookieParts.join('; '));
}

export function clearSessionCookie(res: Response): void {
  const cookieParts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Secure',
    'SameSite=None',
    'Partitioned',
    'Max-Age=0',
    'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
  ];
  res.setHeader('Set-Cookie', cookieParts.join('; '));
}

export function getClientIp(req: Request): string | null {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim().slice(0, 64);
  }
  return (req.ip || req.socket.remoteAddress || '').slice(0, 64) || null;
}

export function extractSessionToken(req: Request): string | null {
  const cookieToken = req.cookies?.[SESSION_COOKIE_NAME];
  if (typeof cookieToken === 'string' && cookieToken.trim().length > 0) {
    return cookieToken.trim();
  }
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice('Bearer '.length).trim();
    if (token.length > 0) {
      return token;
    }
  }
  return null;
}

export function verifyCsrfProtection(
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): void {
  const safeMethods = new Set(['GET', 'HEAD', 'OPTIONS']);
  if (safeMethods.has(req.method.toUpperCase())) {
    next();
    return;
  }

  // Allow non-cookie Bearer token clients without Origin check
  const cookieToken = req.cookies?.[SESSION_COOKIE_NAME];
  if (!cookieToken) {
    next();
    return;
  }

  // Custom header check (cannot be set cross-site without CORS preflight)
  const requestedWith = req.headers['x-requested-with'];
  if (typeof requestedWith === 'string' && requestedWith.length > 0) {
    next();
    return;
  }

  // Origin host check against forwarded host or host header
  const origin = req.headers.origin;
  const hostHeader = req.headers['x-forwarded-host'] || req.headers.host;
  if (typeof origin === 'string' && typeof hostHeader === 'string') {
    try {
      const originHost = new URL(origin).host.toLowerCase();
      const expectedHost = hostHeader.split(',')[0].trim().toLowerCase();
      if (originHost === expectedHost) {
        next();
        return;
      }
    } catch {
      // Fall through to reject
    }
  }

  res.status(403).json({ error: 'CSRF validation failed.' });
}

export async function requireAuth(
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const rawToken = extractSessionToken(req);
    const shouldAuditUnauth = !req.originalUrl.startsWith('/api/auth/me');

    if (!rawToken) {
      if (shouldAuditUnauth) {
        await logAuditEvent({
          userId: null,
          actionType: 'UNAUTHORIZED_ACCESS',
          requestId: req.requestId ?? 'unknown',
          ipAddress: getClientIp(req),
          eventDetails: {
            reason: 'Missing authentication session',
            method: req.method,
            path: req.originalUrl,
          },
        });
      }
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    const tokenHash = hashSessionToken(rawToken);
    const now = new Date();

    const rows = await db
      .select({
        id: users.id,
        fullName: users.fullName,
        email: users.email,
        role: users.role,
        createdAt: users.createdAt,
        updatedAt: users.updatedAt,
        sessionId: sessions.id,
        expiresAt: sessions.expiresAt,
      })
      .from(sessions)
      .innerJoin(users, eq(sessions.userId, users.id))
      .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, now)))
      .limit(1);

    if (rows.length === 0) {
      clearSessionCookie(res);
      if (shouldAuditUnauth) {
        await logAuditEvent({
          userId: null,
          actionType: 'UNAUTHORIZED_ACCESS',
          requestId: req.requestId ?? 'unknown',
          ipAddress: getClientIp(req),
          eventDetails: {
            reason: 'Invalid or expired session',
            method: req.method,
            path: req.originalUrl,
          },
        });
      }
      res.status(401).json({ error: 'Session is invalid or has expired.' });
      return;
    }

    const record = rows[0];
    req.user = {
      id: record.id,
      fullName: record.fullName,
      email: record.email,
      role: record.role,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    };
    req.sessionTokenHash = tokenHash;
    next();
  } catch (error) {
    console.error('Authentication middleware error:', error);
    res.status(500).json({ error: 'Unable to verify authentication.' });
  }
}

export async function requireAdmin(
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  if (req.user.role !== 'ADMIN') {
    await logAuditEvent({
      userId: req.user.id,
      actionType: 'UNAUTHORIZED_ACCESS',
      requestId: req.requestId ?? 'unknown',
      ipAddress: getClientIp(req),
      eventDetails: {
        reason: 'Admin role required',
        method: req.method,
        path: req.originalUrl,
      },
    });
    res.status(403).json({ error: 'Administrator privileges required.' });
    return;
  }

  next();
}
