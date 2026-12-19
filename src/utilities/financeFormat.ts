import type { TranslationSchema } from '../translations/en';
import type { PaymentMethod, SupportedCurrency } from '../types/finance';

export const SUPPORTED_CURRENCIES: SupportedCurrency[] = [
  'RWF',
  'USD',
  'EUR',
  'GBP',
  'KES',
  'UGX',
  'TZS',
  'BIF',
  'CAD',
  'ZAR',
];

export const CURRENCY_NAMES: Record<SupportedCurrency, string> = {
  RWF: 'RWF — Rwandan Franc',
  USD: 'USD — US Dollar',
  EUR: 'EUR — Euro',
  GBP: 'GBP — British Pound',
  KES: 'KES — Kenyan Shilling',
  UGX: 'UGX — Ugandan Shilling',
  TZS: 'TZS — Tanzanian Shilling',
  BIF: 'BIF — Burundian Franc',
  CAD: 'CAD — Canadian Dollar',
  ZAR: 'ZAR — South African Rand',
};

export const CURRENCY_DECIMALS: Record<string, number> = {
  RWF: 0,
  BIF: 0,
  UGX: 0,
  KES: 2,
  TZS: 2,
  USD: 2,
  EUR: 2,
  GBP: 2,
  CAD: 2,
  ZAR: 2,
};

export const DEFAULT_INCOME_CATEGORIES = [
  'Salary',
  'Business',
  'Freelance',
  'Driving / Transport',
  'Delivery',
  'Commission',
  'Gifts',
  'Investments',
  'Other',
];

export const DEFAULT_EXPENSE_CATEGORIES = [
  'Food',
  'Transport',
  'Rent',
  'Internet',
  'Electricity',
  'Water',
  'Education',
  'Healthcare',
  'Family',
  'Business',
  'Entertainment',
  'Shopping',
  'Debt repayment',
  'Savings contribution',
  'Other',
];

export const GOAL_TEMPLATES = [
  'Emergency fund',
  'Buy land',
  'Build a house',
  'Business capital',
  'Education',
  'Family support',
  'Buy a car',
];

export function getCurrencyDecimals(currency: string): number {
  return CURRENCY_DECIMALS[currency.toUpperCase()] ?? 2;
}

export function formatCurrency(value: number | string | null | undefined, currency = 'RWF'): string {
  const num = typeof value === 'number' ? value : Number(value || 0);
  const safe = Number.isFinite(num) ? num : 0;
  const decimals = getCurrencyDecimals(currency);
  const formatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(safe);
  return `${currency.toUpperCase()} ${formatted}`;
}

export function formatCompactCurrency(value: number, currency = 'RWF'): string {
  const safe = Number.isFinite(value) ? value : 0;
  if (Math.abs(safe) >= 1_000_000) {
    return `${currency} ${(safe / 1_000_000).toFixed(1)}M`;
  }
  if (Math.abs(safe) >= 10_000) {
    return `${currency} ${(safe / 1_000).toFixed(0)}k`;
  }
  return formatCurrency(safe, currency);
}

export function getPaymentMethodLabel(method: PaymentMethod, t: TranslationSchema): string {
  switch (method) {
    case 'cash':
      return t.finance.methodCash;
    case 'mobile_money':
      return t.finance.methodMobileMoney;
    case 'bank':
      return t.finance.methodBank;
    case 'card':
      return t.finance.methodCard;
    default:
      return t.finance.methodOther;
  }
}

export function getTodayYmdClient(timezone?: string): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone || undefined,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // fallback below
  }
  return new Date().toISOString().slice(0, 10);
}
