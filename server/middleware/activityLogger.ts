import type { NextFunction, Response } from 'express';
import { createUserSupabaseClient } from '../lib/supabase.ts';
import {
  recordActivityEvent,
  type ActivityModule,
} from '../services/activityService.ts';
import type { AuthenticatedRequest } from './auth.ts';

interface MappedActivityEvent {
  module: ActivityModule;
  eventType: string;
  description: string;
}

function mapRouteAction(
  baseModule: ActivityModule,
  method: string,
  subPath: string,
  baseUrl = ''
): MappedActivityEvent | null {
  const m = method.toUpperCase();
  if (m === 'GET' || m === 'HEAD' || m === 'OPTIONS') return null;

  // Normalize UUID segments to :id for clean semantic matching
  const normalized = subPath
    .replace(/\?.*$/, '')
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, ':id')
    .replace(/\/+$/, '') || '/';

  // Skip noisy internal/playback queue syncs or assistant messages (logged directly with richer safe detail)
  if (baseModule === 'assistant') {
    if (m === 'POST' && normalized === '/conversations') {
      return { module: 'assistant', eventType: 'conversation_created', description: 'Started a new AI conversation.' };
    }
    if (m === 'PATCH' && normalized === '/conversations/:id') {
      return { module: 'assistant', eventType: 'conversation_renamed', description: 'Renamed an AI conversation.' };
    }
    if (m === 'DELETE' && normalized === '/conversations/:id') {
      return { module: 'assistant', eventType: 'conversation_deleted', description: 'Deleted an AI conversation.' };
    }
    return null;
  }

  if (baseModule === 'memory') {
    if (baseUrl.endsWith('/memory-preferences') || normalized.startsWith('/preferences')) {
      return { module: 'memory', eventType: 'memory_preferences_updated', description: 'Updated memory privacy preferences.' };
    }
    if (m === 'POST' && normalized === '/') return { module: 'memory', eventType: 'memory_created', description: 'Saved a personal memory item.' };
    if (m === 'PATCH' && normalized === '/:id') return { module: 'memory', eventType: 'memory_updated', description: 'Updated a personal memory item.' };
    if (m === 'DELETE' && normalized === '/:id') return { module: 'memory', eventType: 'memory_deleted', description: 'Deleted a personal memory item.' };
    return null;
  }

  if (baseModule === 'tasks') {
    if (m === 'POST' && normalized === '/') return { module: 'tasks', eventType: 'task_created', description: 'Created a task.' };
    if (m === 'PATCH' && normalized === '/:id') return { module: 'tasks', eventType: 'task_updated', description: 'Updated a task.' };
    if (m === 'POST' && normalized === '/:id/complete') return { module: 'tasks', eventType: 'task_completed', description: 'Completed a task.' };
    if (m === 'POST' && normalized === '/:id/archive') return { module: 'tasks', eventType: 'task_archived', description: 'Archived a task.' };
    if (m === 'DELETE' && normalized === '/:id') return { module: 'tasks', eventType: 'task_deleted', description: 'Deleted a task.' };
    return null;
  }

  if (baseModule === 'calendar') {
    if (m === 'POST' && normalized === '/') return { module: 'calendar', eventType: 'event_created', description: 'Created a calendar event.' };
    if (m === 'PATCH' && normalized === '/:id') return { module: 'calendar', eventType: 'event_updated', description: 'Updated a calendar event.' };
    if (m === 'DELETE' && normalized === '/:id') return { module: 'calendar', eventType: 'event_deleted', description: 'Deleted a calendar event.' };
    return null;
  }

  if (baseModule === 'reminders') {
    if (m === 'POST' && normalized === '/') return { module: 'reminders', eventType: 'reminder_created', description: 'Created a reminder.' };
    if (m === 'PATCH' && normalized === '/:id') return { module: 'reminders', eventType: 'reminder_updated', description: 'Updated a reminder.' };
    if (m === 'POST' && normalized === '/:id/complete') return { module: 'reminders', eventType: 'reminder_completed', description: 'Completed a reminder.' };
    if (m === 'POST' && normalized === '/:id/snooze') return { module: 'reminders', eventType: 'reminder_snoozed', description: 'Snoozed a reminder.' };
    if (m === 'DELETE' && normalized === '/:id') return { module: 'reminders', eventType: 'reminder_deleted', description: 'Deleted a reminder.' };
    return null;
  }

  if (baseModule === 'notifications') {
    if (m === 'POST' && normalized === '/sync') return null;
    if (m === 'PATCH' && normalized === '/:id/read') return { module: 'notifications', eventType: 'notification_read', description: 'Marked a notification as read.' };
    if (m === 'POST' && normalized === '/read-all') return { module: 'notifications', eventType: 'notifications_read_all', description: 'Marked all notifications as read.' };
    if (m === 'DELETE' && normalized === '/:id') return { module: 'notifications', eventType: 'notification_deleted', description: 'Deleted a notification.' };
    return null;
  }

  if (baseModule === 'finance') {
    // Strictly separate savings_goals module events; NEVER log monetary amounts or notes
    if (normalized.startsWith('/goals')) {
      if (m === 'POST' && normalized === '/goals') return { module: 'savings_goals', eventType: 'savings_goal_created', description: 'Created a financial savings goal.' };
      if (m === 'PATCH' && normalized === '/goals/:id') return { module: 'savings_goals', eventType: 'savings_goal_updated', description: 'Updated a financial savings goal.' };
      if (m === 'POST' && normalized === '/goals/:id/contribute') return { module: 'savings_goals', eventType: 'savings_contribution_recorded', description: 'Recorded a savings goal contribution.' };
      if (m === 'POST' && normalized === '/goals/:id/withdraw') return { module: 'savings_goals', eventType: 'savings_withdrawal_recorded', description: 'Recorded a savings goal withdrawal.' };
      if (m === 'DELETE' && normalized === '/goals/:id') return { module: 'savings_goals', eventType: 'savings_goal_deleted', description: 'Deleted a financial savings goal.' };
      return null;
    }
    if (normalized.startsWith('/transactions')) {
      if (m === 'POST') return { module: 'finance', eventType: 'transaction_recorded', description: 'Recorded a financial transaction.' };
      if (m === 'PATCH') return { module: 'finance', eventType: 'transaction_updated', description: 'Updated a financial transaction.' };
      if (m === 'DELETE') return { module: 'finance', eventType: 'transaction_deleted', description: 'Deleted a financial transaction.' };
    }
    if (normalized.startsWith('/budgets')) {
      if (m === 'POST') return { module: 'finance', eventType: 'budget_created', description: 'Created a budget.' };
      if (m === 'PATCH') return { module: 'finance', eventType: 'budget_updated', description: 'Updated a budget.' };
      if (m === 'DELETE') return { module: 'finance', eventType: 'budget_deleted', description: 'Deleted a budget.' };
    }
    if (normalized.startsWith('/debts')) {
      if (m === 'POST' && normalized.endsWith('/repayments')) return { module: 'finance', eventType: 'debt_repayment_recorded', description: 'Recorded a debt repayment.' };
      if (m === 'POST') return { module: 'finance', eventType: 'debt_created', description: 'Added a debt record.' };
      if (m === 'PATCH') return { module: 'finance', eventType: 'debt_updated', description: 'Updated a debt record.' };
      if (m === 'DELETE') return { module: 'finance', eventType: 'debt_deleted', description: 'Deleted a debt record.' };
    }
    if (normalized.startsWith('/recurring')) {
      if (m === 'POST') return { module: 'finance', eventType: 'recurring_bill_created', description: 'Added a recurring bill or income item.' };
      if (m === 'PATCH') return { module: 'finance', eventType: 'recurring_bill_updated', description: 'Updated a recurring financial item.' };
      if (m === 'DELETE') return { module: 'finance', eventType: 'recurring_bill_deleted', description: 'Deleted a recurring financial item.' };
    }
    if (normalized.startsWith('/preferences')) {
      return { module: 'finance', eventType: 'finance_preferences_updated', description: 'Updated finance preferences.' };
    }
    if (normalized.startsWith('/categories')) {
      return { module: 'finance', eventType: 'finance_category_updated', description: 'Updated finance categories.' };
    }
    return null;
  }

  if (baseModule === 'music') {
    if (normalized === '/recent' || normalized === '/queue' || normalized === '/queue/append') {
      return null; // Avoid noisy rapid playback logging
    }
    if (m === 'POST' && normalized === '/playlists') return { module: 'music', eventType: 'playlist_created', description: 'Created a YouTube music playlist.' };
    if (m === 'PATCH' && normalized === '/playlists/:id') return { module: 'music', eventType: 'playlist_renamed', description: 'Updated a YouTube music playlist.' };
    if (m === 'DELETE' && normalized === '/playlists/:id') return { module: 'music', eventType: 'playlist_deleted', description: 'Deleted a YouTube music playlist.' };
    if (m === 'POST' && normalized === '/playlists/:id/items') return { module: 'music', eventType: 'playlist_track_added', description: 'Added a YouTube track to a playlist.' };
    if (m === 'DELETE' && normalized === '/playlists/:id/items/:id') return { module: 'music', eventType: 'playlist_track_removed', description: 'Removed a YouTube track from a playlist.' };
    if (m === 'PATCH' && normalized === '/preferences') return { module: 'music', eventType: 'music_preferences_updated', description: 'Updated music player preferences.' };
    return null;
  }

  if (baseModule === 'browser') {
    if (normalized.startsWith('/extension/')) return null; // Never log extension polls/heartbeats
    if (m === 'POST' && normalized === '/pairing-code') return { module: 'browser', eventType: 'extension_pairing_code_created', description: 'Generated a Chrome extension pairing code.' };
    if (m === 'POST' && normalized === '/connections/:id/revoke') return { module: 'browser', eventType: 'extension_revoked', description: 'Revoked a Chrome extension connection.' };
    if (m === 'POST' && normalized === '/commands') return { module: 'browser', eventType: 'browser_command_queued', description: 'Queued a browser control command.' };
    if (m === 'POST' && normalized === '/actions/:id/approve') return { module: 'browser', eventType: 'browser_action_approved', description: 'Approved a sensitive browser action.' };
    if (m === 'POST' && normalized === '/actions/:id/cancel') return { module: 'browser', eventType: 'browser_action_cancelled', description: 'Cancelled a browser action.' };
    if (m === 'PATCH' && normalized === '/preferences') return { module: 'browser', eventType: 'browser_preferences_updated', description: 'Updated browser automation privacy settings.' };
    return null;
  }

  return null;
}

export function attachModuleActivityLogger(baseModule: ActivityModule) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    const subPath = req.path || req.url || '/';
    const baseUrl = req.baseUrl || '';
    const method = req.method;

    res.on('finish', () => {
      if (res.statusCode < 200 || res.statusCode >= 300) return;
      if (!req.authUser?.id || !req.accessToken) return;

      const mapped = mapRouteAction(baseModule, method, subPath, baseUrl);
      if (!mapped) return;

      const userClient = createUserSupabaseClient(req.accessToken);
      void recordActivityEvent({
        userClient,
        userId: req.authUser.id,
        module: mapped.module,
        eventType: mapped.eventType,
        description: mapped.description,
        metadata: {
          method: method.toUpperCase(),
          status_code: res.statusCode,
        },
      });
    });

    next();
  };
}
