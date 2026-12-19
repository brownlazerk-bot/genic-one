# GENIC Browser Control — Chrome Extension (Manifest V3)

Connect your desktop Google Chrome browser to your **GENIC AI Assistant** for permission-controlled tab management, safe website navigation, Google Search, webpage inspection, and approval-gated interactions.

## Features

- **Real Tab Management**: List open tabs, read the active tab, open new tabs, switch tabs, close tabs, reload, go back/forward.
- **Safe Navigation & Search**: Open verified `http://` and `https://` websites or launch Google Search queries. Blocks dangerous schemes (`javascript:`, `data:`, `file:`, `chrome:`, etc.) and user-blocked domains.
- **Privacy-First Inspection**: Reads visible titles, headings, links, buttons, concise page text, and non-sensitive form fields. Never reads or fills passwords, credit cards, CVVs, OTPs, cookies, or browser storage.
- **Human Approval Gate**: Sensitive actions (form submission, sending messages, purchases/payments, deleting data, publishing, security settings) are always queued for explicit user approval in GENIC **Browser Control** (`/app/browser`) or this extension popup.
- **Zero Secrets in Extension**: No Supabase keys, Gemini API keys, or service-role credentials are stored in the extension. Pairing exchanges a short-lived one-time code for a revocable SHA-256-hashed opaque token (`genic_ext_...`).

## Permissions Used & Why

| Permission | Reason |
| --- | --- |
| `tabs` | List open tabs, identify the active tab, open/switch/close/reload tabs, and navigate back/forward. |
| `activeTab` | Temporary user-initiated access to inspect the currently focused tab. |
| `scripting` | Inject the safe, self-contained inspection/interaction script when requested by the user or approved action. |
| `storage` | Store the revocable pairing token, server origin, device name, and sync timestamps locally in Chrome. |
| `alarms` | Keep periodic HTTP polling alive under Manifest V3 service worker lifecycle rules (no WebSockets needed on Vercel). |
| `host_permissions` | Communicate strictly with GENIC's API (`https://genic.vercel.app/*` and `http://localhost:3000/*`). |
| `optional_host_permissions` | Requested only when you pair with a custom GENIC server URL (e.g., preview environment) or opt into background inspection across open websites. |

## Install & Load in Chrome (Developer Mode)

1. Apply database migration `supabase/migrations/007_create_browser_automation.sql` in your Supabase SQL Editor.
2. Download or locate the `browser-extension/` folder from this repository.
3. Open Chrome and navigate to `chrome://extensions`.
4. Enable **Developer mode** (top-right toggle).
5. Click **Load unpacked** and select the `browser-extension/` directory.
6. Pin **GENIC Browser Control** in the Chrome toolbar.

## Pair With Your GENIC Account

1. Sign in to GENIC and open **Browser Control** (`/app/browser`).
2. Enter a device label (e.g. `Work Laptop Chrome`) and click **Generate Pairing Code**.
3. Open the **GENIC Browser Control** extension popup in Chrome.
4. Choose your GENIC server URL (`Production`, `Local Dev`, or `Custom URL...`), enter the 8-character code (`XXXX-XXXX`), and click **Connect to GENIC**.
5. Optional: click **Grant** next to *All-site inspection access* if you want GENIC to inspect or interact with open tabs on command.

## Revoking Access

- Click **Disconnect** inside the extension popup, or click **Revoke** next to any device in GENIC **Browser Control** (`/app/browser`). The token is invalidated immediately on the backend.

## Limitations

- Requires desktop Google Chrome 116+ (or Chromium-based desktop browser) running while actions execute.
- Cannot inspect or automate Chrome internal pages (`chrome://`, `chrome-extension://`, Chrome Web Store) or bypass CAPTCHAs, logins, or paywalls.
- Manifest V3 service workers sleep when idle; the extension uses `chrome.alarms` plus active polling so actions execute when Chrome is open and awake.
