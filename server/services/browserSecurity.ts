import { createHash, randomBytes } from 'node:crypto';

export function hashSecretToken(raw: string): string {
  return createHash('sha256').update(raw, 'utf8').digest('hex');
}

export function generatePairingCode(): string {
  const raw = randomBytes(4).toString('hex').toUpperCase();
  return `${raw.slice(0, 4)}-${raw.slice(4, 8)}`;
}

export function normalizePairingCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function formatNormalizedPairingCode(compact: string): string {
  if (compact.length !== 8) return compact;
  return `${compact.slice(0, 4)}-${compact.slice(4, 8)}`;
}

export function generateExtensionToken(): {
  rawToken: string;
  tokenHash: string;
  tokenPrefix: string;
} {
  const secret = randomBytes(32).toString('base64url');
  const rawToken = `genic_ext_${secret}`;
  return {
    rawToken,
    tokenHash: hashSecretToken(rawToken),
    tokenPrefix: rawToken.slice(0, 14),
  };
}

const KNOWN_SITE_SHORTCUTS: Record<string, string> = {
  youtube: 'https://www.youtube.com',
  gmail: 'https://mail.google.com',
  google: 'https://www.google.com',
  'google mail': 'https://mail.google.com',
  'google drive': 'https://drive.google.com',
  drive: 'https://drive.google.com',
  'google docs': 'https://docs.google.com',
  'google sheets': 'https://sheets.google.com',
  'google calendar': 'https://calendar.google.com',
  github: 'https://github.com',
  wikipedia: 'https://www.wikipedia.org',
  linkedin: 'https://www.linkedin.com',
  x: 'https://x.com',
  twitter: 'https://x.com',
  reddit: 'https://www.reddit.com',
  netflix: 'https://www.netflix.com',
  genic: 'https://genic.vercel.app',
  'genic app': 'https://genic.vercel.app',
  whatsapp: 'https://web.whatsapp.com',
  'whatsapp web': 'https://web.whatsapp.com',
  bbc: 'https://www.bbc.com',
  cnn: 'https://www.cnn.com',
};

const BLOCKED_SCHEMES = new Set([
  'javascript:',
  'data:',
  'vbscript:',
  'file:',
  'chrome:',
  'chrome-extension:',
  'chrome-search:',
  'edge:',
  'about:',
  'blob:',
  'ftp:',
  'filesystem:',
  'view-source:',
]);

export function isDomainBlocked(hostname: string, blockedDomains: string[]): boolean {
  const host = hostname.toLowerCase();
  return blockedDomains.some((raw) => {
    const clean = raw.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
    if (!clean) return false;
    return host === clean || host.endsWith(`.${clean}`);
  });
}

export function validateSafeWebUrl(
  rawInput: string,
  blockedDomains: string[] = []
): { ok: true; url: string; hostname: string } | { ok: false; code: string; error: string } {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { ok: false, code: 'INVALID_URL', error: 'A website URL or name is required.' };
  }

  // Shortcut resolution for common site names (e.g., "youtube", "gmail", "genic")
  const shortcut = KNOWN_SITE_SHORTCUTS[trimmed.toLowerCase()];
  let candidate = shortcut || trimmed;

  // Reject explicitly dangerous schemes immediately before URL normalization
  const lower = candidate.toLowerCase();
  for (const scheme of BLOCKED_SCHEMES) {
    if (lower.startsWith(scheme)) {
      return {
        ok: false,
        code: 'UNSAFE_URL_SCHEME',
        error: `Navigation to "${scheme}" URLs is blocked for security. Only http:// and https:// web pages are allowed.`,
      };
    }
  }

  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(candidate)) {
    if (/^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}(\/.*)?$/.test(candidate)) {
      candidate = `https://${candidate}`;
    } else {
      return {
        ok: false,
        code: 'INVALID_URL',
        error: `Invalid web URL "${trimmed}". Please provide a full http(s) URL or a recognized site name.`,
      };
    }
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return { ok: false, code: 'INVALID_URL', error: `Could not parse URL "${trimmed}".` };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return {
      ok: false,
      code: 'UNSAFE_URL_SCHEME',
      error: `Scheme "${parsed.protocol}" is not permitted. Only http: and https: URLs are allowed.`,
    };
  }

  const host = parsed.hostname.toLowerCase();
  if (host === '169.254.169.254' || host === 'metadata.google.internal') {
    return {
      ok: false,
      code: 'BLOCKED_HOST',
      error: 'Cloud metadata addresses are blocked for security.',
    };
  }

  if (isDomainBlocked(host, blockedDomains)) {
    return {
      ok: false,
      code: 'DOMAIN_BLOCKED',
      error: `Navigation to "${host}" is blocked by your GENIC Browser Control privacy settings.`,
    };
  }

  return { ok: true, url: parsed.toString(), hostname: host };
}

export function buildGoogleSearchUrl(query: string): string {
  return `https://www.google.com/search?q=${encodeURIComponent(query.trim())}`;
}

export interface RiskClassification {
  riskLevel: 'safe' | 'sensitive';
  requiresApproval: boolean;
  reason?: string;
}

const SENSITIVE_ACTION_TYPES = new Set([
  'submit_form',
  'send_message',
  'purchase',
  'payment',
  'delete_data',
  'security_settings',
  'publish_content',
]);

const SENSITIVE_CLICK_PATTERN =
  /\b(submit|send|pay|buy|purchase|checkout|order|confirm|delete|remove|trash|erase|publish|post|transfer|wire|unsubscribe|deactivate|close account|reset password|change password|grant access|authorize|approve|sign out all|revoke)\b/i;

const FORBIDDEN_CREDENTIAL_FIELD_PATTERN =
  /(?:^|[^a-z0-9])(password|passwd|passcode|pin|cvv|cvc|card.?number|credit.?card|debit.?card|iban|routing.?number|ssn|social.?security|otp|2fa|verification.?code|cookie|auth.?token|secret.?key|private.?key)(?:$|[^a-z0-9])/i;

export function isForbiddenCredentialField(descriptor: {
  selector?: string;
  label?: string;
  name?: string;
  type?: string;
}): boolean {
  if (descriptor.type?.toLowerCase() === 'password') return true;
  const combined = [descriptor.selector, descriptor.label, descriptor.name, descriptor.type]
    .filter(Boolean)
    .join(' ');
  return FORBIDDEN_CREDENTIAL_FIELD_PATTERN.test(combined);
}

export function classifyBrowserActionRisk(params: {
  actionType: string;
  payload: Record<string, unknown>;
  requireApprovalSensitive: boolean;
  autoApproveSafeNavigation: boolean;
}): RiskClassification {
  const { actionType, payload, requireApprovalSensitive, autoApproveSafeNavigation } = params;

  if (SENSITIVE_ACTION_TYPES.has(actionType)) {
    return {
      riskLevel: 'sensitive',
      requiresApproval: true,
      reason: `Sensitive action "${actionType}" always requires explicit user approval before execution.`,
    };
  }

  if (actionType === 'click_element') {
    const label = [payload.label, payload.text, payload.selector]
      .filter((v): v is string => typeof v === 'string')
      .join(' ');
    if (SENSITIVE_CLICK_PATTERN.test(label)) {
      return {
        riskLevel: 'sensitive',
        requiresApproval: true,
        reason: `Clicking "${label.slice(0, 80)}" may submit data, send a message, purchase, delete, or perform an irreversible change.`,
      };
    }
    if (requireApprovalSensitive && payload.isSubmitButton === true) {
      return {
        riskLevel: 'sensitive',
        requiresApproval: true,
        reason: 'Form submission requires explicit user approval.',
      };
    }
  }

  if (actionType === 'interact_page') {
    const op = typeof payload.operation === 'string' ? payload.operation : '';
    const label = [payload.label, payload.selector, payload.text]
      .filter((v): v is string => typeof v === 'string')
      .join(' ');
    if (op === 'submit_form' || op === 'submit') {
      return {
        riskLevel: 'sensitive',
        requiresApproval: true,
        reason: 'Submitting a webpage form requires explicit human approval.',
      };
    }
    if (op === 'click' && SENSITIVE_CLICK_PATTERN.test(label)) {
      return {
        riskLevel: 'sensitive',
        requiresApproval: true,
        reason: `Clicking "${label.slice(0, 80)}" may trigger a sensitive or irreversible action.`,
      };
    }
  }

  if (actionType === 'close_tab' && payload.isActivePinnedOrImportant === true) {
    return {
      riskLevel: 'sensitive',
      requiresApproval: true,
      reason: 'Closing a pinned or important active tab requires confirmation.',
    };
  }

  // Ordinary safe operations (tab reads, open/switch/reload/search/inspect/scroll)
  const isSafeNav =
    actionType === 'get_open_tabs' ||
    actionType === 'get_current_tab' ||
    actionType === 'open_new_tab' ||
    actionType === 'switch_to_tab' ||
    actionType === 'close_tab' ||
    actionType === 'reload_tab' ||
    actionType === 'navigate_to_url' ||
    actionType === 'search_google' ||
    actionType === 'go_back' ||
    actionType === 'go_forward' ||
    actionType === 'inspect_page' ||
    actionType === 'scroll_page';

  if (isSafeNav) {
    return {
      riskLevel: 'safe',
      requiresApproval: !autoApproveSafeNavigation && actionType !== 'get_open_tabs' && actionType !== 'get_current_tab',
    };
  }

  return {
    riskLevel: 'safe',
    requiresApproval: requireApprovalSensitive && actionType === 'fill_field',
  };
}
