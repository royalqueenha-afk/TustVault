import bcrypt from 'bcrypt';
import { eq } from 'drizzle-orm';
import { Router } from 'express';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import { sessions, users } from '../../db/schema.ts';
import {
  clearSessionCookie,
  extractSessionToken,
  generateSessionToken,
  getClientIp,
  hashSessionToken,
  requireAuth,
  SESSION_TTL_MS,
  setSessionCookie,
  verifyCsrfProtection,
  type AuthRequest,
} from '../middleware/auth.ts';
import { createRateLimiter } from '../middleware/rateLimit.ts';
import { logAuditEvent } from '../services/auditService.ts';

const BCRYPT_ROUNDS = 12;
// Pre-computed dummy hash to equalize timing when account is not found
const DUMMY_PASSWORD_HASH = '$2b$12$C6UzMDM.H6dfI/f/IKxGhu6D6W6W5K8uA3k7cY1xQ0r2s3t4u5v6W';

const registerSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, 'Full name must be at least 2 characters.')
    .max(120, 'Full name must not exceed 120 characters.'),
  email: z
    .string()
    .trim()
    .email('Please provide a valid email address.')
    .max(255, 'Email must not exceed 255 characters.')
    .transform((v) => v.toLowerCase()),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters long.')
    .max(128, 'Password must not exceed 128 characters.')
    .regex(/[A-Z]/, 'Password must include at least one uppercase letter.')
    .regex(/[a-z]/, 'Password must include at least one lowercase letter.')
    .regex(/[0-9]/, 'Password must include at least one number.'),
});

const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .email('Please provide a valid email address.')
    .max(255)
    .transform((v) => v.toLowerCase()),
  password: z.string().min(1, 'Password is required.').max(128),
});

const authRateLimiter = createRateLimiter({
  name: 'auth',
  windowMs: 15 * 60 * 1000,
  maxRequests: 30,
  message: 'Too many authentication attempts. Please try again later.',
});

const router = Router();

router.post('/register', authRateLimiter, async (req: AuthRequest, res) => {
  try {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? 'Invalid registration input.',
      });
      return;
    }

    const { fullName, email, password } = parsed.data;
    const ipAddress = getClientIp(req);
    const requestId = req.requestId ?? 'unknown';

    const existing = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    if (existing.length > 0) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

    // Server-side bootstrap: only if zero ADMIN users exist in the database,
    // designate the initial account as ADMIN; all subsequent registrations are strictly USER.
    // Client-supplied role fields are always ignored.
    const createdUser = await db.transaction(async (tx) => {
      const existingAdmins = await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.role, 'ADMIN'))
        .limit(1);

      const assignedRole: 'ADMIN' | 'USER' = existingAdmins.length === 0 ? 'ADMIN' : 'USER';

      const [inserted] = await tx
        .insert(users)
        .values({
          fullName,
          email,
          passwordHash,
          role: assignedRole,
        })
        .returning({
          id: users.id,
          fullName: users.fullName,
          email: users.email,
          role: users.role,
          createdAt: users.createdAt,
          updatedAt: users.updatedAt,
        });

      return inserted;
    });

    const rawToken = generateSessionToken();
    const tokenHash = hashSessionToken(rawToken);
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

    await db.insert(sessions).values({
      userId: createdUser.id,
      tokenHash,
      ipAddress,
      userAgent: (req.headers['user-agent'] ?? '').slice(0, 500) || null,
      expiresAt,
    });

    setSessionCookie(res, rawToken);

    await logAuditEvent({
      userId: createdUser.id,
      actionType: 'USER_REGISTER',
      requestId,
      ipAddress,
      eventDetails: { email: createdUser.email },
    });

    res.status(201).json({ user: createdUser });
  } catch (error) {
    console.error('Registration error:', error);
    res.status(500).json({ error: 'Registration failed. Please try again.' });
  }
});

router.post('/login', authRateLimiter, async (req: AuthRequest, res) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? 'Invalid login input.',
      });
      return;
    }

    const { email, password } = parsed.data;
    const ipAddress = getClientIp(req);
    const requestId = req.requestId ?? 'unknown';

    const foundUsers = await db
      .select({
        id: users.id,
        fullName: users.fullName,
        email: users.email,
        passwordHash: users.passwordHash,
        role: users.role,
        createdAt: users.createdAt,
        updatedAt: users.updatedAt,
      })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    const user = foundUsers[0];
    const hashToCompare = user?.passwordHash ?? DUMMY_PASSWORD_HASH;
    const isPasswordValid = await bcrypt.compare(password, hashToCompare);

    if (!user || !user.passwordHash || !isPasswordValid) {
      await logAuditEvent({
        userId: user?.id ?? null,
        actionType: 'USER_LOGIN_FAILED',
        requestId,
        ipAddress,
        eventDetails: { email },
      });
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    // Issue a brand new session token on login (prevents session fixation)
    const rawToken = generateSessionToken();
    const tokenHash = hashSessionToken(rawToken);
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

    await db.insert(sessions).values({
      userId: user.id,
      tokenHash,
      ipAddress,
      userAgent: (req.headers['user-agent'] ?? '').slice(0, 500) || null,
      expiresAt,
    });

    setSessionCookie(res, rawToken);

    await logAuditEvent({
      userId: user.id,
      actionType: 'USER_LOGIN',
      requestId,
      ipAddress,
      eventDetails: { email: user.email },
    });

    res.status(200).json({
      user: {
        id: user.id,
        fullName: user.fullName,
        email: user.email,
        role: user.role,
        createdAt: user.createdAt,
        updatedAt: user.updatedAt,
      },
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Login failed. Please try again.' });
  }
});

router.post('/logout', verifyCsrfProtection, async (req: AuthRequest, res) => {
  try {
    const rawToken = extractSessionToken(req);
    const ipAddress = getClientIp(req);
    const requestId = req.requestId ?? 'unknown';

    let userId: string | null = null;
    if (rawToken) {
      const tokenHash = hashSessionToken(rawToken);
      const deleted = await db
        .delete(sessions)
        .where(eq(sessions.tokenHash, tokenHash))
        .returning({ userId: sessions.userId });
      userId = deleted[0]?.userId ?? null;
    }

    clearSessionCookie(res);

    if (userId) {
      await logAuditEvent({
        userId,
        actionType: 'USER_LOGOUT',
        requestId,
        ipAddress,
      });
    }

    res.status(200).json({ message: 'Signed out successfully.' });
  } catch (error) {
    console.error('Logout error:', error);
    res.status(500).json({ error: 'Logout failed.' });
  }
});

router.get('/me', requireAuth, (req: AuthRequest, res) => {
  res.status(200).json({ user: req.user });
});

export default router;
