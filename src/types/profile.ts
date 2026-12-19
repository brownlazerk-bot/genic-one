export type SupportedLanguage = 'en' | 'rw' | 'fr' | 'sw';

export type ThemePreference = 'light' | 'dark' | 'system';

export interface PrivacyPreferences {
  allow_memory_personalization: boolean;
  activity_history_enabled: boolean;
  analytics_opt_in: boolean;
}

export type ResponseStyle = 'concise' | 'balanced' | 'detailed' | 'structured';

export type ResponseLength = 'short' | 'medium' | 'comprehensive';

export interface PersonalizationPreferences {
  response_language: SupportedLanguage;
  response_style: ResponseStyle;
  response_length: ResponseLength;
  interests: string[];
  additional_preferences: string;
}

export interface NotificationPreferences {
  email_digest: boolean;
  security_alerts: boolean;
  product_updates: boolean;
  task_reminders?: boolean;
  event_reminders?: boolean;
  reminder_notifications?: boolean;
  finance_alerts?: boolean;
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
  personalization_preferences: PersonalizationPreferences;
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
  personalization_preferences?: Partial<PersonalizationPreferences>;
}
