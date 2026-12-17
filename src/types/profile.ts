export type SupportedLanguage = 'en' | 'rw' | 'fr' | 'sw';

export type ThemePreference = 'light' | 'dark' | 'system';

export interface PrivacyPreferences {
  allow_memory_personalization: boolean;
  activity_history_enabled: boolean;
  analytics_opt_in: boolean;
}

export interface NotificationPreferences {
  email_digest: boolean;
  security_alerts: boolean;
  product_updates: boolean;
}

export interface UserProfile {
  id: string;
  display_name: string;
  avatar_url: string | null;
  language: SupportedLanguage;
  theme: ThemePreference;
  timezone: string;
  onboarding_completed: boolean;
  privacy_preferences: PrivacyPreferences;
  notification_preferences: NotificationPreferences;
  created_at: string;
  updated_at: string;
}

export interface ProfileUpdatePayload {
  display_name?: string;
  avatar_url?: string | null;
  language?: SupportedLanguage;
  theme?: ThemePreference;
  timezone?: string;
  onboarding_completed?: boolean;
  privacy_preferences?: Partial<PrivacyPreferences>;
  notification_preferences?: Partial<NotificationPreferences>;
}
