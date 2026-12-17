import type { SupportedLanguage } from '../types/profile';
import { en, type TranslationSchema } from './en';
import { fr } from './fr';
import { rw } from './rw';
import { sw } from './sw';

export const TRANSLATIONS: Record<SupportedLanguage, TranslationSchema> = {
  en,
  rw,
  fr,
  sw,
};

export const SUPPORTED_LANGUAGES: Array<{ code: SupportedLanguage; nativeLabel: string }> = [
  { code: 'en', nativeLabel: 'English' },
  { code: 'rw', nativeLabel: 'Kinyarwanda' },
  { code: 'fr', nativeLabel: 'Français' },
  { code: 'sw', nativeLabel: 'Kiswahili' },
];
