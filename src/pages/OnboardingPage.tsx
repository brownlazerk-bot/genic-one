import { Check } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BrandLogo } from '../components/BrandLogo';
import { ThemeSelector } from '../components/ThemeSelector';
import { useAuth } from '../hooks/useAuth';
import { useLanguage } from '../hooks/useLanguage';
import { SUPPORTED_LANGUAGES } from '../translations';
import type {
  PrivacyPreferences,
  SupportedLanguage,
  ThemePreference,
} from '../types/profile';
import { cn } from '../utilities/cn';
import { sanitizeDisplayName } from '../utilities/validation';

export function OnboardingPage() {
  const { user, profile, profileError, updateProfile } = useAuth();
  const { language, setLanguage, t } = useLanguage();
  const navigate = useNavigate();

  const [step, setStep] = useState(0);
  const [displayName, setDisplayName] = useState('');
  const [selectedLang, setSelectedLang] = useState<SupportedLanguage>(language);
  const [selectedTheme, setSelectedTheme] = useState<ThemePreference>('system');
  const [privacy, setPrivacy] = useState<PrivacyPreferences>({
    allow_memory_personalization: true,
    activity_history_enabled: true,
    analytics_opt_in: false,
  });
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (profile) {
      setDisplayName(
        profile.display_name ||
          (typeof user?.user_metadata?.display_name === 'string'
            ? user.user_metadata.display_name
            : '') ||
          ''
      );
      setSelectedLang(profile.language);
      setSelectedTheme(profile.theme);
      setPrivacy(profile.privacy_preferences);
    }
  }, [profile, user]);

  const handleComplete = async (skipOptional = false) => {
    setErrorMsg(null);
    setSaving(true);
    try {
      const safeName =
        sanitizeDisplayName(displayName) ||
        profile?.display_name ||
        user?.email?.split('@')[0] ||
        'GENIC User';

      await updateProfile(
        skipOptional
          ? {
              display_name: safeName,
              onboarding_completed: true,
            }
          : {
              display_name: safeName,
              language: selectedLang,
              theme: selectedTheme,
              privacy_preferences: privacy,
              onboarding_completed: true,
            }
      );

      navigate('/app', { replace: true });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t.settings.saveError);
    } finally {
      setSaving(false);
    }
  };

  const totalSteps = 4;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 dark:bg-[#0B1120] dark:text-slate-100">
      <header className="px-6 py-4 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
        <BrandLogo to="/" />
        <button
          type="button"
          onClick={() => handleComplete(true)}
          disabled={saving}
          className="text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
        >
          {t.onboarding.skipToFinish}
        </button>
      </header>

      <main className="flex-1 flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-8 space-y-8">
          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>{t.onboarding.stepLabel}</span>
              <span className="font-mono tabular-nums">
                {step + 1} / {totalSteps}
              </span>
            </div>
            <div className="grid grid-cols-4 gap-2">
              {[0, 1, 2, 3].map((idx) => (
                <div
                  key={idx}
                  className={cn(
                    'h-1.5 rounded-full transition-colors',
                    idx <= step
                      ? 'bg-blue-600 dark:bg-blue-500'
                      : 'bg-slate-200 dark:bg-slate-800'
                  )}
                />
              ))}
            </div>
            <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-950 dark:text-white pt-2">
              {t.onboarding.title}
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              {t.onboarding.subtitle}
            </p>
          </div>

          {step === 0 && (
            <div className="space-y-4">
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  {t.onboarding.stepNameTitle}
                </h2>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  {t.onboarding.stepNameDesc}
                </p>
              </div>
              <input
                type="text"
                maxLength={80}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder={t.auth.displayNamePlaceholder}
                className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              />
            </div>
          )}

          {step === 1 && (
            <div className="space-y-4">
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  {t.onboarding.stepLanguageTitle}
                </h2>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  {t.onboarding.stepLanguageDesc}
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {SUPPORTED_LANGUAGES.map((lang) => {
                  const active = selectedLang === lang.code;
                  return (
                    <button
                      key={lang.code}
                      type="button"
                      onClick={() => {
                        setSelectedLang(lang.code);
                        setLanguage(lang.code);
                      }}
                      className={cn(
                        'flex items-center justify-between px-4 py-3 min-h-[44px] rounded-lg border text-sm font-medium transition-colors cursor-pointer',
                        active
                          ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/30 text-blue-700 dark:text-blue-300'
                          : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 text-slate-800 dark:text-slate-200'
                      )}
                    >
                      <span>{lang.nativeLabel}</span>
                      {active && <Check className="w-4 h-4 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  {t.onboarding.stepThemeTitle}
                </h2>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  {t.onboarding.stepThemeDesc}
                </p>
              </div>
              <ThemeSelector onSelect={(next) => setSelectedTheme(next)} />
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  {t.onboarding.stepPrivacyTitle}
                </h2>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  {t.onboarding.stepPrivacyDesc}
                </p>
              </div>

              <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                <label className="flex items-start justify-between gap-4 p-4 cursor-pointer">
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

                <label className="flex items-start justify-between gap-4 p-4 cursor-pointer">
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

                <label className="flex items-start justify-between gap-4 p-4 cursor-pointer">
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
            </div>
          )}

          {(errorMsg || profileError) && (
            <div
              role="alert"
              className="p-3.5 rounded-lg border border-red-300 dark:border-red-500/40 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300"
            >
              {errorMsg || profileError}
            </div>
          )}

          <div className="flex items-center justify-between gap-4 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setStep((s) => Math.max(0, s - 1))}
              disabled={step === 0 || saving}
              className="px-4 py-2 min-h-[40px] text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              {t.common.back}
            </button>

            <div className="flex items-center gap-3">
              {step > 0 && step < totalSteps - 1 && (
                <button
                  type="button"
                  onClick={() => setStep((s) => Math.min(totalSteps - 1, s + 1))}
                  disabled={saving}
                  className="px-4 py-2 min-h-[40px] text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                >
                  {t.common.skip}
                </button>
              )}

              {step < totalSteps - 1 ? (
                <button
                  type="button"
                  onClick={() => setStep((s) => Math.min(totalSteps - 1, s + 1))}
                  className="px-5 py-2 min-h-[40px] text-sm font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 transition-colors cursor-pointer"
                >
                  {t.onboarding.nextStep}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => handleComplete(false)}
                  disabled={saving}
                  className="px-5 py-2 min-h-[40px] text-sm font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 disabled:opacity-50 transition-colors cursor-pointer"
                >
                  {saving ? t.onboarding.completing : t.onboarding.completeButton}
                </button>
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
