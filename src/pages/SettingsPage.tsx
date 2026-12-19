import { LogOut, Upload } from 'lucide-react';
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { AvatarBadge } from '../components/AvatarBadge';
import { LanguageSelector } from '../components/LanguageSelector';
import { PersonalizationPanel } from '../components/memory/PersonalizationPanel';
import { PWAInstallButton } from '../components/pwa/PWAInstallButton';
import { AccountPrivacyLifecyclePanel } from '../components/settings/AccountPrivacyLifecyclePanel';
import { ThemeSelector } from '../components/ThemeSelector';
import { useAuth } from '../hooks/useAuth';
import { useLanguage } from '../hooks/useLanguage';
import { useTheme } from '../hooks/useTheme';
import { DashboardLayout } from '../layouts/DashboardLayout';
import {
  fetchFinancePreferences,
  updateFinancePreferences,
} from '../services/financeService';
import { uploadAvatarFile } from '../services/profileService';
import type { SupportedCurrency } from '../types/finance';
import type {
  NotificationPreferences,
  PrivacyPreferences,
  SupportedLanguage,
  ThemePreference,
} from '../types/profile';
import { CURRENCY_NAMES, SUPPORTED_CURRENCIES } from '../utilities/financeFormat';
import { COMMON_TIMEZONES } from '../utilities/timezones';
import {
  isSafeHttpOrStorageUrl,
  sanitizeDisplayName,
} from '../utilities/validation';

export function SettingsPage() {
  const { user, session, profile, updateProfile, signOut } = useAuth();
  const { t, setLanguage } = useLanguage();
  const { setTheme } = useTheme();
  const navigate = useNavigate();

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [displayName, setDisplayName] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [timezone, setTimezone] = useState('Africa/Kigali');
  const [selectedLang, setSelectedLang] = useState<SupportedLanguage>('en');
  const [selectedTheme, setSelectedTheme] = useState<ThemePreference>('system');
  const [privacy, setPrivacy] = useState<PrivacyPreferences>({
    allow_memory_personalization: true,
    activity_history_enabled: true,
    analytics_opt_in: false,
  });
  const [notifications, setNotifications] = useState<NotificationPreferences>({
    email_digest: true,
    security_alerts: true,
    product_updates: false,
    task_reminders: true,
    event_reminders: true,
    reminder_notifications: true,
    finance_alerts: true,
  });

  const [financeAvailable, setFinanceAvailable] = useState(false);
  const [defaultCurrency, setDefaultCurrency] = useState<SupportedCurrency>('RWF');
  const [rolloverMode, setRolloverMode] = useState<'reset' | 'carry_forward'>('reset');

  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!profile) return;
    setDisplayName(profile.display_name || '');
    setAvatarUrl(profile.avatar_url || '');
    setTimezone(profile.timezone || 'Africa/Kigali');
    setSelectedLang(profile.language || 'en');
    setSelectedTheme(profile.theme || 'system');
    setPrivacy(profile.privacy_preferences);
    setNotifications({
      email_digest: profile.notification_preferences.email_digest,
      security_alerts: profile.notification_preferences.security_alerts,
      product_updates: profile.notification_preferences.product_updates,
      task_reminders: profile.notification_preferences.task_reminders !== false,
      event_reminders: profile.notification_preferences.event_reminders !== false,
      reminder_notifications:
        profile.notification_preferences.reminder_notifications !== false,
      finance_alerts: profile.notification_preferences.finance_alerts !== false,
    });
  }, [profile]);

  useEffect(() => {
    let cancelled = false;
    async function loadFinPrefs() {
      if (!session?.access_token) return;
      try {
        const res = await fetchFinancePreferences(session.access_token);
        if (cancelled) return;
        setFinanceAvailable(true);
        setDefaultCurrency(res.preferences.default_currency);
        setRolloverMode(res.preferences.budget_rollover_mode);
      } catch {
        // Non-blocking if migration 005 has not been applied yet
      }
    }
    loadFinPrefs();
    return () => {
      cancelled = true;
    };
  }, [session?.access_token]);

  const handleAvatarUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file || !session?.access_token) return;

    setStatusMessage(null);
    setUploadingAvatar(true);
    try {
      const storageRef = await uploadAvatarFile(session.access_token, file);
      setAvatarUrl(storageRef);
      await updateProfile({ avatar_url: storageRef });
      setStatusMessage({ type: 'success', text: t.settings.saveSuccess });
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : t.settings.saveError,
      });
    } finally {
      setUploadingAvatar(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setStatusMessage(null);

    const cleanName = sanitizeDisplayName(displayName);
    if (!cleanName) {
      setStatusMessage({ type: 'error', text: t.auth.errors.displayNameRequired });
      return;
    }

    if (avatarUrl.trim() && !isSafeHttpOrStorageUrl(avatarUrl)) {
      setStatusMessage({ type: 'error', text: t.settings.saveError });
      return;
    }

    setSaving(true);
    try {
      await updateProfile({
        display_name: cleanName,
        avatar_url: avatarUrl.trim() || null,
        timezone,
        language: selectedLang,
        theme: selectedTheme,
        privacy_preferences: privacy,
        notification_preferences: notifications,
      });
      if (financeAvailable && session?.access_token) {
        await updateFinancePreferences(session.access_token, {
          default_currency: defaultCurrency,
          budget_rollover_mode: rolloverMode,
          finance_reminders_enabled: notifications.finance_alerts !== false,
        });
      }
      setStatusMessage({ type: 'success', text: t.settings.saveSuccess });
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : t.settings.saveError,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSignOut = async () => {
    await signOut();
    navigate('/', { replace: true });
  };

  return (
    <DashboardLayout pageTitle={t.settings.title}>
      <form onSubmit={handleSubmit} className="space-y-8 max-w-3xl">
        <div className="space-y-1">
          <h2 className="font-display text-2xl font-semibold text-slate-950 dark:text-white">
            {t.settings.title}
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {t.settings.subtitle}
          </p>
        </div>

        {/* Profile Information */}
        <section className="p-6 sm:p-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-6">
          <div className="space-y-1">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              {t.settings.profileSectionTitle}
            </h3>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {t.settings.profileSectionDesc}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-5 pt-2">
            <AvatarBadge
              name={displayName || user?.email || 'G'}
              email={user?.email}
              avatarUrl={avatarUrl || null}
              size="lg"
            />
            <div className="space-y-2 flex-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleAvatarUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploadingAvatar}
                  className="inline-flex items-center gap-2 px-3.5 py-2 min-h-[38px] text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Upload className="w-3.5 h-3.5 shrink-0" />
                  <span>{uploadingAvatar ? t.common.saving : t.settings.uploadAvatar}</span>
                </button>
                {avatarUrl && (
                  <button
                    type="button"
                    onClick={() => setAvatarUrl('')}
                    className="px-3 py-2 min-h-[38px] text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 cursor-pointer"
                  >
                    {t.settings.removeAvatar}
                  </button>
                )}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t.settings.avatarHint}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div className="space-y-1.5">
              <label
                htmlFor="settings-email"
                className="block text-sm font-medium text-slate-800 dark:text-slate-200"
              >
                {t.settings.emailReadonlyLabel}
              </label>
              <input
                id="settings-email"
                type="email"
                value={user?.email || ''}
                readOnly
                disabled
                className="w-full min-h-[42px] px-3.5 py-2 text-sm rounded-lg bg-slate-100 dark:bg-slate-900/50 text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-800 cursor-not-allowed"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="settings-display-name"
                className="block text-sm font-medium text-slate-800 dark:text-slate-200"
              >
                {t.settings.displayNameLabel}
              </label>
              <input
                id="settings-display-name"
                type="text"
                required
                maxLength={80}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full min-h-[42px] px-3.5 py-2 text-sm rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="settings-avatar-url"
                className="block text-sm font-medium text-slate-800 dark:text-slate-200"
              >
                {t.settings.avatarLabel}
              </label>
              <input
                id="settings-avatar-url"
                type="text"
                maxLength={500}
                value={avatarUrl}
                onChange={(e) => setAvatarUrl(e.target.value)}
                placeholder="https://..."
                className="w-full min-h-[42px] px-3.5 py-2 text-sm rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="settings-timezone"
                className="block text-sm font-medium text-slate-800 dark:text-slate-200"
              >
                {t.settings.timezoneLabel}
              </label>
              <select
                id="settings-timezone"
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                className="w-full min-h-[42px] px-3.5 py-2 text-sm rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                {COMMON_TIMEZONES.map((tz) => (
                  <option key={tz} value={tz}>
                    {tz}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </section>

        {/* Language & Appearance */}
        <section className="p-6 sm:p-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-6">
          <div className="space-y-1">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              {t.settings.appearanceSectionTitle}
            </h3>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {t.settings.appearanceSectionDesc}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            <div className="space-y-2">
              <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                {t.language.label}
              </p>
              <LanguageSelector
                onSelect={(next) => {
                  setSelectedLang(next);
                  setLanguage(next);
                }}
              />
            </div>

            <div className="space-y-2">
              <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                {t.theme.label}
              </p>
              <ThemeSelector
                onSelect={(next) => {
                  setSelectedTheme(next);
                  setTheme(next);
                }}
              />
            </div>
          </div>
        </section>

        {/* Privacy Preferences */}
        <section className="p-6 sm:p-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-5">
          <div className="space-y-1">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              {t.settings.privacySectionTitle}
            </h3>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {t.settings.privacySectionDesc}
            </p>
          </div>

          <div className="divide-y divide-slate-200 dark:divide-slate-800 border-t border-slate-200 dark:border-slate-800">
            <label className="flex items-start justify-between gap-4 py-4 cursor-pointer">
              <div>
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  {t.settings.privacyMemoryLabel}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {t.settings.privacyMemoryDesc}
                </p>
              </div>
              <input
                type="checkbox"
                checked={privacy.allow_memory_personalization}
                onChange={(e) =>
                  setPrivacy((prev) => ({
                    ...prev,
                    allow_memory_personalization: e.target.checked,
                  }))
                }
                className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
              />
            </label>

            <label className="flex items-start justify-between gap-4 py-4 cursor-pointer">
              <div>
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  {t.settings.privacyActivityLabel}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {t.settings.privacyActivityDesc}
                </p>
              </div>
              <input
                type="checkbox"
                checked={privacy.activity_history_enabled}
                onChange={(e) =>
                  setPrivacy((prev) => ({
                    ...prev,
                    activity_history_enabled: e.target.checked,
                  }))
                }
                className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
              />
            </label>

            <label className="flex items-start justify-between gap-4 pt-4 cursor-pointer">
              <div>
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  {t.settings.privacyAnalyticsLabel}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {t.settings.privacyAnalyticsDesc}
                </p>
              </div>
              <input
                type="checkbox"
                checked={privacy.analytics_opt_in}
                onChange={(e) =>
                  setPrivacy((prev) => ({
                    ...prev,
                    analytics_opt_in: e.target.checked,
                  }))
                }
                className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
              />
            </label>
          </div>
        </section>

        {/* Notification Preferences */}
        <section className="p-6 sm:p-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-5">
          <div className="space-y-1">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              {t.settings.notificationsSectionTitle}
            </h3>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {t.settings.notificationsSectionDesc}
            </p>
          </div>

          <div className="divide-y divide-slate-200 dark:divide-slate-800 border-t border-slate-200 dark:border-slate-800">
            <label className="flex items-start justify-between gap-4 py-4 cursor-pointer">
              <div>
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  {t.settings.notifDigestLabel}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {t.settings.notifDigestDesc}
                </p>
              </div>
              <input
                type="checkbox"
                checked={notifications.email_digest}
                onChange={(e) =>
                  setNotifications((prev) => ({
                    ...prev,
                    email_digest: e.target.checked,
                  }))
                }
                className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
              />
            </label>

            <label className="flex items-start justify-between gap-4 py-4 cursor-pointer">
              <div>
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  {t.settings.notifSecurityLabel}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {t.settings.notifSecurityDesc}
                </p>
              </div>
              <input
                type="checkbox"
                checked={notifications.security_alerts}
                onChange={(e) =>
                  setNotifications((prev) => ({
                    ...prev,
                    security_alerts: e.target.checked,
                  }))
                }
                className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
              />
            </label>

            <label className="flex items-start justify-between gap-4 py-4 cursor-pointer">
              <div>
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  {t.settings.notifUpdatesLabel}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {t.settings.notifUpdatesDesc}
                </p>
              </div>
              <input
                type="checkbox"
                checked={notifications.product_updates}
                onChange={(e) =>
                  setNotifications((prev) => ({
                    ...prev,
                    product_updates: e.target.checked,
                  }))
                }
                className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
              />
            </label>

            <label className="flex items-start justify-between gap-4 py-4 cursor-pointer">
              <div>
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  {t.settings.notifTaskRemindersLabel}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {t.settings.notifTaskRemindersDesc}
                </p>
              </div>
              <input
                type="checkbox"
                checked={notifications.task_reminders !== false}
                onChange={(e) =>
                  setNotifications((prev) => ({
                    ...prev,
                    task_reminders: e.target.checked,
                  }))
                }
                className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
              />
            </label>

            <label className="flex items-start justify-between gap-4 py-4 cursor-pointer">
              <div>
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  {t.settings.notifEventRemindersLabel}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {t.settings.notifEventRemindersDesc}
                </p>
              </div>
              <input
                type="checkbox"
                checked={notifications.event_reminders !== false}
                onChange={(e) =>
                  setNotifications((prev) => ({
                    ...prev,
                    event_reminders: e.target.checked,
                  }))
                }
                className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
              />
            </label>

            <label className="flex items-start justify-between gap-4 py-4 cursor-pointer">
              <div>
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  {t.settings.notifReminderNotificationsLabel}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {t.settings.notifReminderNotificationsDesc}
                </p>
              </div>
              <input
                type="checkbox"
                checked={notifications.reminder_notifications !== false}
                onChange={(e) =>
                  setNotifications((prev) => ({
                    ...prev,
                    reminder_notifications: e.target.checked,
                  }))
                }
                className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
              />
            </label>

            <label className="flex items-start justify-between gap-4 pt-4 cursor-pointer">
              <div>
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  {t.settings.notifFinanceAlertsLabel}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {t.settings.notifFinanceAlertsDesc}
                </p>
              </div>
              <input
                type="checkbox"
                checked={notifications.finance_alerts !== false}
                onChange={(e) =>
                  setNotifications((prev) => ({
                    ...prev,
                    finance_alerts: e.target.checked,
                  }))
                }
                className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
              />
            </label>
          </div>
        </section>

        {/* Finance Preferences */}
        {financeAvailable && (
          <section className="p-6 sm:p-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-5">
            <div className="space-y-1">
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                {t.settings.financePrefsSectionTitle}
              </h3>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                {t.settings.financePrefsSectionDesc}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <div className="space-y-1.5">
                <label
                  htmlFor="settings-default-currency"
                  className="block text-sm font-medium text-slate-800 dark:text-slate-200"
                >
                  {t.settings.defaultCurrencyLabel}
                </label>
                <select
                  id="settings-default-currency"
                  value={defaultCurrency}
                  onChange={(e) => setDefaultCurrency(e.target.value as SupportedCurrency)}
                  className="w-full min-h-[42px] px-3.5 py-2 text-sm rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                >
                  {SUPPORTED_CURRENCIES.map((c) => (
                    <option key={c} value={c}>
                      {CURRENCY_NAMES[c]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="settings-budget-rollover"
                  className="block text-sm font-medium text-slate-800 dark:text-slate-200"
                >
                  {t.settings.budgetRolloverLabel}
                </label>
                <select
                  id="settings-budget-rollover"
                  value={rolloverMode}
                  onChange={(e) =>
                    setRolloverMode(e.target.value as 'reset' | 'carry_forward')
                  }
                  className="w-full min-h-[42px] px-3.5 py-2 text-sm rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                >
                  <option value="reset">{t.settings.rolloverReset}</option>
                  <option value="carry_forward">{t.settings.rolloverCarryForward}</option>
                </select>
              </div>
            </div>
          </section>
        )}

        {statusMessage && (
          <div
            role={statusMessage.type === 'error' ? 'alert' : 'status'}
            className={
              statusMessage.type === 'error'
                ? 'p-3.5 rounded-lg border border-red-300 dark:border-red-500/40 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300'
                : 'p-3.5 rounded-lg border border-emerald-300 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/40 text-xs text-emerald-800 dark:text-emerald-200'
            }
          >
            {statusMessage.text}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-4">
          <button
            type="submit"
            disabled={saving}
            className="px-6 py-2.5 min-h-[44px] text-sm font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 disabled:opacity-50 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            {saving ? t.common.saving : t.common.save}
          </button>
        </div>
      </form>

      <div className="mt-8 space-y-8 max-w-3xl">
        <PersonalizationPanel />

        <AccountPrivacyLifecyclePanel />

        {/* Install App (PWA) */}
        <section className="p-6 sm:p-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              {t.pwa.settingsSectionTitle}
            </h3>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {t.pwa.settingsSectionDesc}
            </p>
          </div>
          <PWAInstallButton />
        </section>

        {/* Account Sign Out */}
        <section className="p-6 sm:p-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              {t.settings.accountSectionTitle}
            </h3>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {t.settings.accountSectionDesc}
            </p>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 min-h-[40px] text-sm font-medium rounded-lg border border-red-300 dark:border-red-500/40 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors cursor-pointer shrink-0"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            <span>{t.common.signOut}</span>
          </button>
        </section>
      </div>
    </DashboardLayout>
  );
}
