import type { SupabaseClient } from '@supabase/supabase-js';
import type { ProductivityToolActionRecord } from './assistantProductivityTools.ts';
import {
  buildGoogleSearchUrl,
  isForbiddenCredentialField,
  validateSafeWebUrl,
} from './browserSecurity.ts';
import {
  enqueueBrowserAction,
  getBrowserOverview,
  isMissingBrowserTableError,
  waitForBrowserActionCompletion,
  type BrowserActionRecord,
  type BrowserConnectionRecord,
} from './browserService.ts';

export const BROWSER_TOOL_DECLARATIONS = [
  {
    type: 'function' as const,
    name: 'get_browser_status',
    description:
      'Check whether the user’s GENIC Chrome Extension is connected/online, inspect browser preferences, open tabs count, and any pending approvals.',
    parameters: {
      type: 'object' as const,
      properties: {},
    },
  },
  {
    type: 'function' as const,
    name: 'get_open_tabs',
    description:
      'Retrieve the real list of open tabs reported by the user’s connected GENIC Chrome Extension.',
    parameters: {
      type: 'object' as const,
      properties: {},
    },
  },
  {
    type: 'function' as const,
    name: 'get_current_tab',
    description:
      'Get the currently active browser tab’s title and URL from the connected GENIC Chrome Extension.',
    parameters: {
      type: 'object' as const,
      properties: {},
    },
  },
  {
    type: 'function' as const,
    name: 'open_new_tab',
    description:
      'Open a new Chrome tab to a safe http(s) URL or recognized site name (e.g., "youtube", "gmail", "google", "genic"). Never use unsafe URL schemes.',
    parameters: {
      type: 'object' as const,
      properties: {
        url: {
          type: 'string',
          description: 'Full http(s) URL or recognized site name like "youtube", "gmail", "github", or "genic".',
        },
        active: {
          type: 'boolean',
          description: 'Whether to focus the new tab immediately (default true).',
        },
      },
      required: ['url'],
    },
  },
  {
    type: 'function' as const,
    name: 'switch_to_tab',
    description:
      'Find and activate an existing Chrome tab by tab_id or by matching title/URL keyword (for example "gmail", "google", or "youtube"). If no matching tab exists, report honestly so you can offer to open it.',
    parameters: {
      type: 'object' as const,
      properties: {
        tab_id: {
          type: 'number',
          description: 'Optional exact Chrome tab ID from get_open_tabs.',
        },
        match: {
          type: 'string',
          description: 'Title or URL keyword to find the tab (e.g., "Gmail", "Google", "YouTube").',
        },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'close_tab',
    description:
      'Close a Chrome tab by tab_id, keyword match, or the current active tab. Pinned or critical active tabs require human approval.',
    parameters: {
      type: 'object' as const,
      properties: {
        tab_id: {
          type: 'number',
          description: 'Optional exact Chrome tab ID to close (defaults to active tab).',
        },
        match: {
          type: 'string',
          description: 'Optional title/URL keyword of the tab to close.',
        },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'reload_tab',
    description: 'Reload the active Chrome tab or a specific tab ID.',
    parameters: {
      type: 'object' as const,
      properties: {
        tab_id: {
          type: 'number',
          description: 'Optional exact Chrome tab ID (defaults to active tab).',
        },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'navigate_to_url',
    description:
      'Navigate the currently active Chrome tab to a safe http(s) website URL or recognized site name (e.g., "genic", "youtube", "gmail").',
    parameters: {
      type: 'object' as const,
      properties: {
        url: {
          type: 'string',
          description: 'Destination http(s) URL or site name.',
        },
        tab_id: {
          type: 'number',
          description: 'Optional specific Chrome tab ID (defaults to active tab).',
        },
      },
      required: ['url'],
    },
  },
  {
    type: 'function' as const,
    name: 'search_google',
    description:
      'Open Google Search in Chrome with the user’s search query (in a new tab by default). Never fabricate search results; tell the user Chrome opened the search query.',
    parameters: {
      type: 'object' as const,
      properties: {
        query: {
          type: 'string',
          description: 'Search terms to query on Google.',
        },
        new_tab: {
          type: 'boolean',
          description: 'Open in a new tab (default true).',
        },
      },
      required: ['query'],
    },
  },
  {
    type: 'function' as const,
    name: 'browser_history_nav',
    description: 'Navigate backward or forward in the active Chrome tab history.',
    parameters: {
      type: 'object' as const,
      properties: {
        direction: {
          type: 'string',
          enum: ['back', 'forward'],
        },
      },
      required: ['direction'],
    },
  },
  {
    type: 'function' as const,
    name: 'inspect_current_page',
    description:
      'Inspect the visible content of the currently active authorized webpage in Chrome (headings, visible text summary, links, buttons, and non-password form fields). Never reads passwords, cookies, or hidden account secrets.',
    parameters: {
      type: 'object' as const,
      properties: {
        max_chars: {
          type: 'number',
          description: 'Maximum text excerpt length (default 2500, max 5000).',
        },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'interact_with_page',
    description:
      'Perform a permission-controlled interaction on the active authorized webpage: click an element, fill a non-sensitive text field, select a dropdown option, scroll the page, or request submitting a form. Sensitive actions (form submission, send, pay, buy, delete, publish) are AUTOMATICALLY queued for human approval in GENIC Browser Control.',
    parameters: {
      type: 'object' as const,
      properties: {
        operation: {
          type: 'string',
          enum: ['click', 'fill', 'select', 'scroll', 'submit_form'],
        },
        selector: {
          type: 'string',
          description: 'CSS selector or target identifier from inspect_current_page.',
        },
        label: {
          type: 'string',
          description: 'Visible button/link/field label to match or display in approval preview.',
        },
        value: {
          type: 'string',
          description: 'Text to type (for fill) or option value (for select).',
        },
        direction: {
          type: 'string',
          enum: ['up', 'down', 'top', 'bottom'],
          description: 'Scroll direction when operation=scroll.',
        },
      },
      required: ['operation'],
    },
  },
];

export const BROWSER_TOOL_NAMES = new Set(BROWSER_TOOL_DECLARATIONS.map((t) => t.name));

function disconnectedResponse() {
  return {
    output: {
      ok: false,
      code: 'EXTENSION_DISCONNECTED',
      error:
        'No GENIC Chrome Extension is currently connected and online. Open Browser Control (/app/browser) in GENIC to pair or reconnect the desktop Chrome extension.',
    },
  };
}

function formatActionOutcome(action: BrowserActionRecord): {
  output: Record<string, unknown>;
  action: ProductivityToolActionRecord;
} {
  if (action.status === 'pending_approval') {
    return {
      output: {
        ok: true,
        queuedForApproval: true,
        requiresHumanApproval: true,
        status: 'pending_approval',
        actionId: action.id,
        summary: action.summary,
        reason: (action.payload_json?.approvalReason as string) || 'Sensitive action requires approval.',
        note: 'This sensitive action was NOT executed yet. It is waiting for explicit user approval in GENIC Browser Control (/app/browser) or the Chrome extension popup.',
      },
      action: {
        tool: action.action_type,
        summary: `Approval required: ${action.summary}`,
        entityType: 'browser',
        entityId: action.id,
      },
    };
  }

  if (action.status === 'completed') {
    return {
      output: {
        ok: true,
        executedByChrome: true,
        status: 'completed',
        actionId: action.id,
        summary: action.summary,
        result: action.result_json || {},
      },
      action: {
        tool: action.action_type,
        summary: action.summary,
        entityType: 'browser',
        entityId: action.id,
      },
    };
  }

  if (action.status === 'failed' || action.status === 'cancelled' || action.status === 'expired') {
    return {
      output: {
        ok: false,
        executedByChrome: false,
        status: action.status,
        actionId: action.id,
        error: action.error_message || `Browser action ${action.status}.`,
      },
      action: {
        tool: action.action_type,
        summary: `Browser action ${action.status}: ${action.summary}`,
        entityType: 'browser',
        entityId: action.id,
      },
    };
  }

  return {
    output: {
      ok: true,
      executedByChrome: false,
      queuedForExtension: true,
      status: action.status,
      actionId: action.id,
      summary: action.summary,
      note: 'Command was queued for your connected Chrome extension, which has not reported completion yet (service worker may be waking up). Be honest and do NOT claim the action already succeeded until Chrome confirms.',
    },
    action: {
      tool: action.action_type,
      summary: `Queued: ${action.summary}`,
      entityType: 'browser',
      entityId: action.id,
    },
  };
}

function findMatchingTab(
  conn: BrowserConnectionRecord,
  opts: { tabId?: number; match?: string }
) {
  const tabs = conn.open_tabs_json || [];
  if (typeof opts.tabId === 'number') {
    const exact = tabs.find((t) => t.id === opts.tabId);
    if (exact) return exact;
  }
  const needle = (opts.match || '').trim().toLowerCase();
  if (needle) {
    return (
      tabs.find((t) => t.title.toLowerCase().includes(needle)) ||
      tabs.find((t) => t.url.toLowerCase().includes(needle)) ||
      null
    );
  }
  return null;
}

export async function executeBrowserToolCall(params: {
  name: string;
  args: Record<string, unknown>;
  userClient: SupabaseClient;
  userId: string;
}): Promise<{
  output: Record<string, unknown>;
  action?: ProductivityToolActionRecord;
}> {
  const { name, args, userClient, userId } = params;

  try {
    const overview = await getBrowserOverview(userClient, userId);

    if (name === 'get_browser_status') {
      const conn = overview.activeConnection;
      return {
        output: {
          ok: true,
          connected: Boolean(conn),
          online: Boolean(conn?.is_online),
          extensionEnabled: overview.preferences.extension_enabled,
          browser: conn
            ? {
                id: conn.id,
                deviceLabel: conn.device_label,
                browserName: conn.browser_name,
                browserVersion: conn.browser_version,
                extensionVersion: conn.extension_version,
                lastSeenAt: conn.last_seen_at,
                openTabsCount: conn.open_tabs_json.length,
                activeTab: conn.active_tab_json,
              }
            : null,
          pendingApprovalsCount: overview.pendingApprovals.length,
          preferences: overview.preferences,
        },
        action: {
          tool: 'get_browser_status',
          summary: conn?.is_online
            ? `Chrome connected (${conn.device_label})`
            : 'Checked Chrome Extension status (disconnected)',
          entityType: 'browser',
        },
      };
    }

    if (!overview.preferences.extension_enabled) {
      return {
        output: {
          ok: false,
          code: 'BROWSER_CONTROL_DISABLED',
          error: 'Browser automation is currently paused in your GENIC Browser Control privacy settings.',
        },
      };
    }

    const conn = overview.activeConnection;
    if (!conn || !conn.is_online) {
      return disconnectedResponse();
    }

    if (name === 'get_open_tabs') {
      const action = await enqueueBrowserAction({
        userClient,
        userId,
        connectionId: conn.id,
        actionType: 'get_open_tabs',
        summary: 'List open Chrome tabs',
        payload: {},
        preferences: overview.preferences,
      });
      const final = await waitForBrowserActionCompletion({
        userClient,
        userId,
        actionId: action.id,
        timeoutMs: 6500,
      });
      if (final.status === 'completed') {
        return formatActionOutcome(final);
      }
      // Return last live snapshot honestly if extension poll didn't finish in time
      return {
        output: {
          ok: true,
          executedByChrome: false,
          fromRecentSnapshot: true,
          snapshotAt: conn.last_seen_at,
          tabs: conn.open_tabs_json,
          activeTab: conn.active_tab_json,
        },
        action: {
          tool: 'get_open_tabs',
          summary: `Listed ${conn.open_tabs_json.length} open Chrome tab(s)`,
          entityType: 'browser',
        },
      };
    }

    if (name === 'get_current_tab') {
      const action = await enqueueBrowserAction({
        userClient,
        userId,
        connectionId: conn.id,
        actionType: 'get_current_tab',
        summary: 'Get active Chrome tab',
        payload: {},
        preferences: overview.preferences,
      });
      const final = await waitForBrowserActionCompletion({
        userClient,
        userId,
        actionId: action.id,
        timeoutMs: 6000,
      });
      if (final.status === 'completed') return formatActionOutcome(final);
      return {
        output: {
          ok: true,
          executedByChrome: false,
          fromRecentSnapshot: true,
          snapshotAt: conn.last_seen_at,
          activeTab: conn.active_tab_json,
        },
      };
    }

    if (name === 'open_new_tab') {
      const rawUrl = typeof args.url === 'string' ? args.url : '';
      const validated = validateSafeWebUrl(rawUrl, overview.preferences.blocked_domains);
      if (!validated.ok) {
        return { output: { ok: false, code: validated.code, error: validated.error } };
      }
      const action = await enqueueBrowserAction({
        userClient,
        userId,
        connectionId: conn.id,
        actionType: 'open_new_tab',
        summary: `Open new tab: ${validated.hostname}`,
        targetUrl: validated.url,
        payload: { url: validated.url, active: args.active !== false },
        preferences: overview.preferences,
      });
      const final = await waitForBrowserActionCompletion({ userClient, userId, actionId: action.id });
      return formatActionOutcome(final);
    }

    if (name === 'navigate_to_url') {
      const rawUrl = typeof args.url === 'string' ? args.url : '';
      const validated = validateSafeWebUrl(rawUrl, overview.preferences.blocked_domains);
      if (!validated.ok) {
        return { output: { ok: false, code: validated.code, error: validated.error } };
      }
      const action = await enqueueBrowserAction({
        userClient,
        userId,
        connectionId: conn.id,
        actionType: 'navigate_to_url',
        summary: `Navigate to ${validated.hostname}`,
        targetUrl: validated.url,
        payload: {
          url: validated.url,
          ...(typeof args.tab_id === 'number' ? { tabId: args.tab_id } : {}),
        },
        preferences: overview.preferences,
      });
      const final = await waitForBrowserActionCompletion({ userClient, userId, actionId: action.id });
      return formatActionOutcome(final);
    }

    if (name === 'search_google') {
      const query = typeof args.query === 'string' ? args.query.trim() : '';
      if (!query) {
        return { output: { ok: false, error: 'A Google search query is required.' } };
      }
      const searchUrl = buildGoogleSearchUrl(query);
      const action = await enqueueBrowserAction({
        userClient,
        userId,
        connectionId: conn.id,
        actionType: 'search_google',
        summary: `Search Google for "${query.slice(0, 80)}"`,
        targetUrl: searchUrl,
        payload: { query, url: searchUrl, newTab: args.new_tab !== false },
        preferences: overview.preferences,
      });
      const final = await waitForBrowserActionCompletion({ userClient, userId, actionId: action.id });
      return formatActionOutcome(final);
    }

    if (name === 'switch_to_tab') {
      const tabId = typeof args.tab_id === 'number' ? args.tab_id : undefined;
      const match = typeof args.match === 'string' ? args.match.trim() : undefined;
      const found = findMatchingTab(conn, { tabId, match });
      if (!found && match) {
        return {
          output: {
            ok: false,
            code: 'TAB_NOT_FOUND',
            error: `No open Chrome tab matched "${match}".`,
            openTabsCount: conn.open_tabs_json.length,
            note: 'Ask the user if they would like to open it in a new tab.',
          },
        };
      }
      const targetTabId = found?.id ?? tabId;
      if (typeof targetTabId !== 'number') {
        return {
          output: { ok: false, error: 'Specify either tab_id or a title/URL match keyword.' },
        };
      }
      const action = await enqueueBrowserAction({
        userClient,
        userId,
        connectionId: conn.id,
        actionType: 'switch_to_tab',
        summary: `Switch to tab: ${found?.title || `#${targetTabId}`}`,
        targetUrl: found?.url || null,
        targetTitle: found?.title || null,
        payload: { tabId: targetTabId, match },
        preferences: overview.preferences,
      });
      const final = await waitForBrowserActionCompletion({ userClient, userId, actionId: action.id });
      return formatActionOutcome(final);
    }

    if (name === 'close_tab') {
      const tabId = typeof args.tab_id === 'number' ? args.tab_id : undefined;
      const match = typeof args.match === 'string' ? args.match.trim() : undefined;
      const found = match ? findMatchingTab(conn, { tabId, match }) : conn.active_tab_json;
      if (match && !found) {
        return {
          output: { ok: false, code: 'TAB_NOT_FOUND', error: `No open Chrome tab matched "${match}".` },
        };
      }
      const isActivePinnedOrImportant = Boolean(
        found?.pinned ||
          (found &&
            /mail\.google\.com|docs\.google\.com|bank|checkout|payment/i.test(found.url || ''))
      );
      const action = await enqueueBrowserAction({
        userClient,
        userId,
        connectionId: conn.id,
        actionType: 'close_tab',
        summary: `Close tab: ${found?.title || (tabId ? `#${tabId}` : 'active tab')}`,
        targetUrl: found?.url || null,
        targetTitle: found?.title || null,
        payload: {
          ...(found?.id ?? tabId ? { tabId: found?.id ?? tabId } : {}),
          isActivePinnedOrImportant,
        },
        preferences: overview.preferences,
      });
      const final = await waitForBrowserActionCompletion({ userClient, userId, actionId: action.id });
      return formatActionOutcome(final);
    }

    if (name === 'reload_tab') {
      const tabId = typeof args.tab_id === 'number' ? args.tab_id : undefined;
      const action = await enqueueBrowserAction({
        userClient,
        userId,
        connectionId: conn.id,
        actionType: 'reload_tab',
        summary: tabId ? `Reload tab #${tabId}` : 'Reload active Chrome tab',
        payload: typeof tabId === 'number' ? { tabId } : {},
        preferences: overview.preferences,
      });
      const final = await waitForBrowserActionCompletion({ userClient, userId, actionId: action.id });
      return formatActionOutcome(final);
    }

    if (name === 'browser_history_nav') {
      const dir = args.direction === 'forward' ? 'forward' : 'back';
      const action = await enqueueBrowserAction({
        userClient,
        userId,
        connectionId: conn.id,
        actionType: dir === 'forward' ? 'go_forward' : 'go_back',
        summary: dir === 'forward' ? 'Navigate forward in browser' : 'Navigate back in browser',
        payload: {},
        preferences: overview.preferences,
      });
      const final = await waitForBrowserActionCompletion({ userClient, userId, actionId: action.id });
      return formatActionOutcome(final);
    }

    if (name === 'inspect_current_page') {
      if (!overview.preferences.allow_page_inspection) {
        return {
          output: {
            ok: false,
            code: 'INSPECTION_DISABLED',
            error: 'Page inspection is turned off in your GENIC Browser Control privacy settings.',
          },
        };
      }
      const maxChars =
        typeof args.max_chars === 'number'
          ? Math.min(5000, Math.max(500, Math.round(args.max_chars)))
          : 2500;
      const action = await enqueueBrowserAction({
        userClient,
        userId,
        connectionId: conn.id,
        actionType: 'inspect_page',
        summary: `Inspect active tab: ${conn.active_tab_json?.title || 'current page'}`,
        targetUrl: conn.active_tab_json?.url || null,
        targetTitle: conn.active_tab_json?.title || null,
        payload: { maxChars },
        preferences: overview.preferences,
      });
      const final = await waitForBrowserActionCompletion({
        userClient,
        userId,
        actionId: action.id,
        timeoutMs: 9000,
      });
      return formatActionOutcome(final);
    }

    if (name === 'interact_with_page') {
      if (!overview.preferences.allow_page_interaction) {
        return {
          output: {
            ok: false,
            code: 'INTERACTION_DISABLED',
            error: 'Page interaction is turned off in your GENIC Browser Control privacy settings.',
          },
        };
      }
      const operation = typeof args.operation === 'string' ? args.operation : '';
      const selector = typeof args.selector === 'string' ? args.selector.trim() : '';
      const label = typeof args.label === 'string' ? args.label.trim() : '';
      const value = typeof args.value === 'string' ? args.value : '';
      const direction =
        args.direction === 'up' || args.direction === 'top' || args.direction === 'bottom'
          ? args.direction
          : 'down';

      if (
        (operation === 'fill' || operation === 'select') &&
        isForbiddenCredentialField({ selector, label })
      ) {
        return {
          output: {
            ok: false,
            code: 'CREDENTIAL_FIELD_BLOCKED',
            error:
              'GENIC never reads or fills password, payment card, CVV, OTP, or security credential fields.',
          },
        };
      }

      const actionType =
        operation === 'scroll'
          ? 'scroll_page'
          : operation === 'submit_form'
            ? 'submit_form'
            : operation === 'click'
              ? 'click_element'
              : 'interact_page';

      const summaryMap: Record<string, string> = {
        scroll: `Scroll page ${direction}`,
        click: `Click "${label || selector || 'element'}"`,
        fill: `Fill "${label || selector || 'field'}"`,
        select: `Select option in "${label || selector || 'dropdown'}"`,
        submit_form: `Submit form "${label || selector || 'current form'}"`,
      };

      const action = await enqueueBrowserAction({
        userClient,
        userId,
        connectionId: conn.id,
        actionType,
        summary: summaryMap[operation] || `Interact (${operation})`,
        targetUrl: conn.active_tab_json?.url || null,
        targetTitle: conn.active_tab_json?.title || null,
        payload: { operation, selector, label, value, direction },
        preferences: overview.preferences,
      });
      const final = await waitForBrowserActionCompletion({
        userClient,
        userId,
        actionId: action.id,
        timeoutMs: action.status === 'pending_approval' ? 100 : 9000,
      });
      return formatActionOutcome(final);
    }

    return { output: { ok: false, error: `Unknown browser tool: ${name}` } };
  } catch (err) {
    if (err && typeof err === 'object' && isMissingBrowserTableError(err as { code?: string })) {
      return {
        output: {
          ok: false,
          code: 'MIGRATION_REQUIRED',
          error:
            'Browser automation database tables are not created yet. Apply supabase/migrations/007_create_browser_automation.sql.',
        },
      };
    }
    return {
      output: {
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to run browser control tool.',
      },
    };
  }
}
