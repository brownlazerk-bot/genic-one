import { z } from 'zod';

export const uuidParamSchema = z.string().uuid();

export const createPairingCodeSchema = z.object({
  device_label: z.string().trim().min(1).max(80).default('Chrome Desktop'),
});

export const pairExtensionSchema = z.object({
  pairing_code: z.string().trim().min(6).max(16),
  browser_name: z.string().trim().max(60).optional().default('Chrome'),
  browser_version: z.string().trim().max(40).optional().default(''),
  extension_version: z.string().trim().max(30).optional().default('1.0.0'),
  device_label: z.string().trim().min(1).max(80).optional(),
  granted_permissions: z.array(z.string().max(120)).max(30).optional().default([]),
});

export const updateBrowserPreferencesSchema = z
  .object({
    extension_enabled: z.boolean().optional(),
    allow_page_inspection: z.boolean().optional(),
    allow_page_interaction: z.boolean().optional(),
    require_approval_sensitive: z.boolean().optional(),
    auto_approve_safe_navigation: z.boolean().optional(),
    blocked_domains: z
      .array(z.string().trim().min(1).max(120))
      .max(50)
      .optional(),
  })
  .refine((v) => Object.keys(v).length > 0, {
    message: 'At least one browser preference field is required.',
  });

export const tabSnapshotSchema = z.object({
  id: z.number().int(),
  windowId: z.number().int().optional(),
  title: z.string().max(400).default(''),
  url: z.string().max(2000).default(''),
  active: z.boolean().default(false),
  pinned: z.boolean().optional().default(false),
  status: z.string().max(40).optional(),
  favIconUrl: z.string().max(1000).optional(),
});

export const extensionHeartbeatSchema = z.object({
  browser_version: z.string().trim().max(40).optional(),
  extension_version: z.string().trim().max(30).optional(),
  granted_permissions: z.array(z.string().max(120)).max(30).optional(),
  active_tab: tabSnapshotSchema.nullable().optional(),
  open_tabs: z.array(tabSnapshotSchema).max(100).optional(),
});

export const extensionActionResultSchema = z.object({
  action_id: z.string().uuid(),
  ok: z.boolean(),
  result: z.record(z.string(), z.unknown()).optional(),
  error: z.string().max(1000).optional(),
  active_tab: tabSnapshotSchema.nullable().optional(),
  open_tabs: z.array(tabSnapshotSchema).max(100).optional(),
});

export const quickBrowserCommandSchema = z.object({
  action_type: z.enum([
    'get_open_tabs',
    'get_current_tab',
    'open_new_tab',
    'switch_to_tab',
    'close_tab',
    'reload_tab',
    'navigate_to_url',
    'search_google',
    'go_back',
    'go_forward',
    'inspect_page',
    'scroll_page',
  ]),
  tab_id: z.number().int().optional(),
  url: z.string().max(2000).optional(),
  query: z.string().max(300).optional(),
  direction: z.enum(['up', 'down', 'top', 'bottom']).optional(),
});
