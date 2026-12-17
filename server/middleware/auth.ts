import type { NextFunction, Request, Response } from 'express';
import { createPublicSupabaseClient, isSupabaseConfigured } from '../lib/supabase.ts';

export interface AuthenticatedUser {
  id: string;
  email: string | null;
  displayNameMeta: string | null;
}

export interface AuthenticatedRequest extends Request {
  authUser?: AuthenticatedUser;
  accessToken?: string;
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  if (!isSupabaseConfigured()) {
    res.status(503).json({
      error: 'Authentication service is not configured yet.',
    });
    return;
  }

  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Missing or invalid authorization token.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token || token.length > 8192) {
    res.status(401).json({ error: 'Invalid authorization token.' });
    return;
  }

  try {
    const supabase = createPublicSupabaseClient();
    const { data, error } = await supabase.auth.getUser(token);

    if (error || !data.user) {
      res.status(401).json({ error: 'Session expired or unauthorized.' });
      return;
    }

    const rawDisplay = data.user.user_metadata?.display_name;
    req.authUser = {
      id: data.user.id,
      email: data.user.email ?? null,
      displayNameMeta: typeof rawDisplay === 'string' ? rawDisplay.trim() : null,
    };
    req.accessToken = token;
    next();
  } catch {
    res.status(401).json({ error: 'Unable to verify session.' });
  }
}
