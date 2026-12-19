/**
 * Self-contained DOM inspection and interaction helper injected via
 * chrome.scripting.executeScript({ target: { tabId }, func: runGenicPageAction, args: [command] }).
 *
 * Security invariants:
 * - Never reads or fills password, payment card, CVV, OTP, or security fields.
 * - Never reads document.cookie, localStorage, sessionStorage, or hidden inputs.
 * - Stops cleanly when a CAPTCHA or bot-verification challenge is detected.
 */

export function runGenicPageAction(command) {
  const FORBIDDEN_PATTERN =
    /\b(password|passwd|passcode|pin\b|cvv|cvc|card.?number|credit.?card|debit.?card|iban|routing.?number|ssn|social.?security|otp|2fa|verification.?code|auth.?token|secret.?key|private.?key|cookie)\b/i;

  function isForbiddenElement(el) {
    if (!el || !(el instanceof Element)) return false;
    const tag = el.tagName.toLowerCase();
    const type = (el.getAttribute('type') || '').toLowerCase();
    if (type === 'password' || type === 'hidden') return true;
    const descriptors = [
      el.getAttribute('name') || '',
      el.getAttribute('id') || '',
      el.getAttribute('aria-label') || '',
      el.getAttribute('placeholder') || '',
      el.getAttribute('autocomplete') || '',
      tag === 'input' && el.id
        ? (document.querySelector(`label[for="${CSS.escape(el.id)}"]`)?.textContent || '')
        : '',
    ]
      .join(' ')
      .trim();
    if (FORBIDDEN_PATTERN.test(descriptors)) return true;
    const autocomplete = (el.getAttribute('autocomplete') || '').toLowerCase();
    if (autocomplete.includes('cc-') || autocomplete.includes('password') || autocomplete.includes('one-time-code')) {
      return true;
    }
    return false;
  }

  function detectCaptcha() {
    const captchaSelectors = [
      'iframe[src*="recaptcha"]',
      'iframe[src*="hcaptcha"]',
      'iframe[src*="challenges.cloudflare.com"]',
      '.g-recaptcha',
      '.h-captcha',
      '.cf-turnstile',
    ];
    for (const sel of captchaSelectors) {
      const node = document.querySelector(sel);
      if (node && isVisible(node)) return true;
    }
    const textSample = (document.body?.innerText || '').slice(0, 1200).toLowerCase();
    if (
      textSample.includes('verify you are human') ||
      textSample.includes('i am not a robot') ||
      textSample.includes('complete the captcha')
    ) {
      return true;
    }
    return false;
  }

  function isVisible(el) {
    if (!el || !(el instanceof Element)) return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) {
      return false;
    }
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function buildSelector(el) {
    if (el.id && /^[a-zA-Z][\w-]*$/.test(el.id)) {
      return `#${el.id}`;
    }
    const name = el.getAttribute('name');
    if (name && /^[\w-]+$/.test(name)) {
      return `${el.tagName.toLowerCase()}[name="${name}"]`;
    }
    const aria = el.getAttribute('aria-label');
    if (aria && aria.length < 80) {
      return `${el.tagName.toLowerCase()}[aria-label="${aria.replace(/"/g, '\\"')}"]`;
    }
    const parts = [];
    let current = el;
    while (current && current.tagName && current.tagName.toLowerCase() !== 'body' && parts.length < 4) {
      let part = current.tagName.toLowerCase();
      const parent = current.parentElement;
      if (parent) {
        const siblings = Array.from(parent.children).filter((c) => c.tagName === current.tagName);
        if (siblings.length > 1) {
          part += `:nth-of-type(${siblings.indexOf(current) + 1})`;
        }
      }
      parts.unshift(part);
      current = parent;
    }
    return parts.join(' > ');
  }

  function cleanText(raw, maxLen) {
    return String(raw || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, maxLen);
  }

  function findTargetElement(selector, label) {
    if (selector) {
      try {
        const direct = document.querySelector(selector);
        if (direct && isVisible(direct)) return direct;
      } catch {
        // Fall through to label search if selector is not valid CSS
      }
    }
    if (label) {
      const needle = label.trim().toLowerCase();
      const candidates = Array.from(
        document.querySelectorAll('a, button, input, textarea, select, [role="button"], label')
      ).filter(isVisible);

      for (const el of candidates) {
        const text = (el.textContent || '').trim().toLowerCase();
        const aria = (el.getAttribute('aria-label') || '').trim().toLowerCase();
        const placeholder = (el.getAttribute('placeholder') || '').trim().toLowerCase();
        const name = (el.getAttribute('name') || '').trim().toLowerCase();
        if (
          text === needle ||
          aria === needle ||
          placeholder === needle ||
          name === needle
        ) {
          if (el.tagName.toLowerCase() === 'label' && el.getAttribute('for')) {
            const linked = document.getElementById(el.getAttribute('for'));
            if (linked) return linked;
          }
          return el;
        }
      }
      for (const el of candidates) {
        const combined = [
          el.textContent || '',
          el.getAttribute('aria-label') || '',
          el.getAttribute('placeholder') || '',
          el.getAttribute('title') || '',
        ]
          .join(' ')
          .toLowerCase();
        if (combined.includes(needle)) {
          if (el.tagName.toLowerCase() === 'label' && el.getAttribute('for')) {
            const linked = document.getElementById(el.getAttribute('for'));
            if (linked) return linked;
          }
          return el;
        }
      }
    }
    return null;
  }

  function scrollPage(direction) {
    const step = Math.round(window.innerHeight * 0.78);
    if (direction === 'top') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (direction === 'bottom') {
      window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'smooth' });
    } else if (direction === 'up') {
      window.scrollBy({ top: -step, behavior: 'smooth' });
    } else {
      window.scrollBy({ top: step, behavior: 'smooth' });
    }
    return {
      ok: true,
      direction,
      scrollY: Math.round(window.scrollY),
      scrollHeight: Math.round(document.documentElement.scrollHeight),
    };
  }

  const action = command?.actionType || 'inspect_page';
  const payload = command?.payload || {};

  if (action === 'scroll_page' || payload.operation === 'scroll') {
    return scrollPage(payload.direction || 'down');
  }

  if (action === 'inspect_page') {
    const maxChars = Math.min(5000, Math.max(500, Number(payload.maxChars) || 2500));
    const captchaDetected = detectCaptcha();

    const headings = Array.from(document.querySelectorAll('h1, h2, h3'))
      .filter(isVisible)
      .slice(0, 15)
      .map((el) => ({
        level: el.tagName.toLowerCase(),
        text: cleanText(el.textContent, 140),
      }))
      .filter((h) => h.text);

    const buttons = Array.from(document.querySelectorAll('button, [role="button"], input[type="submit"], input[type="button"]'))
      .filter(isVisible)
      .slice(0, 20)
      .map((el) => ({
        text: cleanText(
          el.textContent || el.getAttribute('value') || el.getAttribute('aria-label'),
          80
        ),
        selector: buildSelector(el),
        disabled: el.hasAttribute('disabled'),
      }))
      .filter((b) => b.text);

    const links = Array.from(document.querySelectorAll('a[href]'))
      .filter(isVisible)
      .slice(0, 20)
      .map((el) => {
        const href = el.getAttribute('href') || '';
        const safeHref = /^https?:/i.test(el.href) ? el.href.slice(0, 300) : href.slice(0, 120);
        return {
          text: cleanText(el.textContent || el.getAttribute('aria-label'), 80),
          href: safeHref,
          selector: buildSelector(el),
        };
      })
      .filter((l) => l.text);

    const fields = Array.from(document.querySelectorAll('input, textarea, select'))
      .filter((el) => isVisible(el) && !isForbiddenElement(el))
      .slice(0, 15)
      .map((el) => {
        const tag = el.tagName.toLowerCase();
        const linkedLabel = el.id
          ? document.querySelector(`label[for="${CSS.escape(el.id)}"]`)?.textContent
          : '';
        return {
          tag,
          type: (el.getAttribute('type') || (tag === 'textarea' ? 'textarea' : tag)).toLowerCase(),
          label: cleanText(
            linkedLabel || el.getAttribute('aria-label') || el.getAttribute('placeholder') || el.getAttribute('name'),
            80
          ),
          selector: buildSelector(el),
        };
      });

    const bodyText = cleanText(document.body?.innerText || '', maxChars);

    return {
      ok: true,
      url: location.href,
      title: document.title,
      captchaDetected,
      headings,
      buttons,
      links,
      formFields: fields,
      textExcerpt: bodyText,
      note: captchaDetected
        ? 'A CAPTCHA or verification challenge was detected. GENIC will not attempt to bypass it.'
        : 'Password, payment, OTP, cookie, and hidden fields are automatically excluded.',
    };
  }

  if (detectCaptcha()) {
    return {
      ok: false,
      code: 'CAPTCHA_DETECTED',
      error: 'A CAPTCHA or verification challenge is visible on this page. Complete it manually in Chrome; GENIC never bypasses challenges.',
    };
  }

  const operation =
    action === 'click_element'
      ? 'click'
      : action === 'submit_form'
        ? 'submit_form'
        : payload.operation || '';

  const target = findTargetElement(payload.selector, payload.label);

  if (operation === 'click') {
    if (!target) {
      return {
        ok: false,
        code: 'ELEMENT_NOT_FOUND',
        error: `Could not find clickable element matching "${payload.label || payload.selector || ''}".`,
      };
    }
    if (isForbiddenElement(target)) {
      return {
        ok: false,
        code: 'CREDENTIAL_FIELD_BLOCKED',
        error: 'Blocked interaction with a password or security-sensitive element.',
      };
    }
    target.scrollIntoView({ block: 'center', behavior: 'smooth' });
    target.click();
    return {
      ok: true,
      operation: 'click',
      clickedText: cleanText(target.textContent || target.getAttribute('aria-label') || target.tagName, 100),
      url: location.href,
    };
  }

  if (operation === 'fill') {
    if (!target) {
      return {
        ok: false,
        code: 'ELEMENT_NOT_FOUND',
        error: `Could not find form field matching "${payload.label || payload.selector || ''}".`,
      };
    }
    const tag = target.tagName.toLowerCase();
    if (tag !== 'input' && tag !== 'textarea') {
      return { ok: false, code: 'NOT_FILLABLE', error: 'Selected element is not a text input or textarea.' };
    }
    if (isForbiddenElement(target)) {
      return {
        ok: false,
        code: 'CREDENTIAL_FIELD_BLOCKED',
        error: 'GENIC never fills password, card, CVV, OTP, or security credential fields.',
      };
    }
    target.focus();
    const proto = tag === 'textarea' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
    if (setter) {
      setter.call(target, String(payload.value ?? ''));
    } else {
      target.value = String(payload.value ?? '');
    }
    target.dispatchEvent(new Event('input', { bubbles: true }));
    target.dispatchEvent(new Event('change', { bubbles: true }));
    return {
      ok: true,
      operation: 'fill',
      field: cleanText(target.getAttribute('aria-label') || target.getAttribute('name') || payload.label, 80),
      url: location.href,
    };
  }

  if (operation === 'select') {
    if (!target || target.tagName.toLowerCase() !== 'select') {
      return {
        ok: false,
        code: 'ELEMENT_NOT_FOUND',
        error: `Could not find dropdown matching "${payload.label || payload.selector || ''}".`,
      };
    }
    if (isForbiddenElement(target)) {
      return {
        ok: false,
        code: 'CREDENTIAL_FIELD_BLOCKED',
        error: 'Blocked interaction with a sensitive dropdown.',
      };
    }
    const desired = String(payload.value ?? '').trim().toLowerCase();
    const option = Array.from(target.options).find(
      (opt) => opt.value.toLowerCase() === desired || opt.text.trim().toLowerCase() === desired
    );
    if (!option) {
      return {
        ok: false,
        code: 'OPTION_NOT_FOUND',
        error: `Option "${payload.value}" was not found in the dropdown.`,
      };
    }
    target.value = option.value;
    target.dispatchEvent(new Event('change', { bubbles: true }));
    return {
      ok: true,
      operation: 'select',
      selectedText: option.text,
      url: location.href,
    };
  }

  if (operation === 'submit_form') {
    const form =
      (target && target.tagName.toLowerCase() === 'form'
        ? target
        : target?.closest('form')) ||
      document.querySelector('form');
    if (!form) {
      return { ok: false, code: 'FORM_NOT_FOUND', error: 'No form was found on the active page.' };
    }
    if (typeof form.requestSubmit === 'function') {
      form.requestSubmit();
    } else {
      form.submit();
    }
    return {
      ok: true,
      operation: 'submit_form',
      url: location.href,
    };
  }

  return { ok: false, code: 'UNSUPPORTED_OPERATION', error: `Unsupported page operation: ${operation}` };
}
