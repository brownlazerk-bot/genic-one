import { Plus, X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '../../hooks/useAuth';
import { useLanguage } from '../../hooks/useLanguage';
import { SUPPORTED_LANGUAGES } from '../../translations';
import type {
  PersonalizationPreferences,
  ResponseLength,
  ResponseStyle,
  SupportedLanguage,
} from '../../types/profile';
import { sanitizeDisplayName } from '../../utilities/validation';

export function PersonalizationPanel() {
  const { profile, updateProfile } = useAuth();
  const { t } = useLanguage();

  const [displayName, setDisplayName] = useState('');
  const [responseLanguage, setResponseLanguage] = useState<SupportedLanguage>('en');
  const [responseStyle, setResponseStyle] = useState<ResponseStyle>('balanced');
  const [responseLength, setResponseLength] = useState<ResponseLength>('medium');
  const [interests, setInterests] = useState<string[]>([]);
  const [interestInput, setInterestInput] = useState('');
  const [additionalPrefs, setAdditionalPrefs] = useState('');
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!profile) return;
    setDisplayName(profile.display_name || '');
    const p: PersonalizationPreferences = profile.personalization_preferences || {
      response_language: profile.language || 'en',
      response_style: 'balanced',
      response_length: 'medium',
      interests: [],
      additional_preferences: '',
    };
    setResponseLanguage(p.response_language || profile.language || 'en');
    setResponseStyle(p.response_style || 'balanced');
    setResponseLength(p.response_length || 'medium');
    setInterests(Array.isArray(p.interests) ? p.interests : []);
    setAdditionalPrefs(p.additional_preferences || '');
  }, [profile]);

  const handleAddInterest = () => {
    const trimmed = interestInput.trim().slice(0, 60);
    if (!trimmed) return;
    if (interests.length >= 15) return;
    if (!interests.some((item) => item.toLowerCase() === trimmed.toLowerCase())) {
      setInterests((prev) => [...prev, trimmed]);
    }
    setInterestInput('');
  };

  const handleRemoveInterest = (target: string) => {
    setInterests((prev) => prev.filter((item) => item !== target));
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setStatusMessage(null);

    const cleanName = sanitizeDisplayName(displayName);
    if (!cleanName) {
      setStatusMessage({ type: 'error', text: t.auth.errors.displayNameRequired });
      return;
    }

    setSaving(true);
    try {
      await updateProfile({
        display_name: cleanName,
        personalization_preferences: {
          response_language: responseLanguage,
          response_style: responseStyle,
          response_length: responseLength,
          interests,
          additional_preferences: additionalPrefs.trim(),
        },
      });
      setStatusMessage({ type: 'success', text: t.personalization.savedSuccess });
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : t.settings.saveError,
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={handleSave}
      className="p-6 sm:p-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-6 max-w-3xl"
    >
      <div className="space-y-1">
        <h3 className="font-display text-lg font-semibold text-slate-950 dark:text-white">
          {t.personalization.sectionTitle}
        </h3>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          {t.personalization.sectionDesc}
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
        <div className="space-y-1.5">
          <label
            htmlFor="pers-display-name"
            className="block text-sm font-medium text-slate-800 dark:text-slate-200"
          >
            {t.settings.displayNameLabel}
          </label>
          <input
            id="pers-display-name"
            type="text"
            maxLength={80}
            required
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            className="w-full min-h-[42px] px-3.5 py-2 text-sm rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          />
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {t.personalization.displayNameHelper}
          </p>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="pers-response-lang"
            className="block text-sm font-medium text-slate-800 dark:text-slate-200"
          >
            {t.personalization.responseLanguageLabel}
          </label>
          <select
            id="pers-response-lang"
            value={responseLanguage}
            onChange={(e) => setResponseLanguage(e.target.value as SupportedLanguage)}
            className="w-full min-h-[42px] px-3.5 py-2 text-sm rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            {SUPPORTED_LANGUAGES.map((lang) => (
              <option key={lang.code} value={lang.code}>
                {lang.nativeLabel}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="pers-response-style"
            className="block text-sm font-medium text-slate-800 dark:text-slate-200"
          >
            {t.personalization.responseStyleLabel}
          </label>
          <select
            id="pers-response-style"
            value={responseStyle}
            onChange={(e) => setResponseStyle(e.target.value as ResponseStyle)}
            className="w-full min-h-[42px] px-3.5 py-2 text-sm rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <option value="concise">{t.personalization.styleConcise}</option>
            <option value="balanced">{t.personalization.styleBalanced}</option>
            <option value="detailed">{t.personalization.styleDetailed}</option>
            <option value="structured">{t.personalization.styleStructured}</option>
          </select>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="pers-response-length"
            className="block text-sm font-medium text-slate-800 dark:text-slate-200"
          >
            {t.personalization.responseLengthLabel}
          </label>
          <select
            id="pers-response-length"
            value={responseLength}
            onChange={(e) => setResponseLength(e.target.value as ResponseLength)}
            className="w-full min-h-[42px] px-3.5 py-2 text-sm rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <option value="short">{t.personalization.lengthShort}</option>
            <option value="medium">{t.personalization.lengthMedium}</option>
            <option value="comprehensive">{t.personalization.lengthComprehensive}</option>
          </select>
        </div>
      </div>

      {/* Interests List */}
      <div className="space-y-2.5">
        <label
          htmlFor="pers-interest-input"
          className="block text-sm font-medium text-slate-800 dark:text-slate-200"
        >
          {t.personalization.interestsLabel}
        </label>
        <div className="flex gap-2">
          <input
            id="pers-interest-input"
            type="text"
            maxLength={60}
            value={interestInput}
            onChange={(e) => setInterestInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAddInterest();
              }
            }}
            placeholder={t.personalization.interestsPlaceholder}
            className="flex-1 min-h-[42px] px-3.5 py-2 text-sm rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          />
          <button
            type="button"
            onClick={handleAddInterest}
            className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[42px] text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>{t.personalization.addInterestButton}</span>
          </button>
        </div>

        {interests.length > 0 && (
          <div className="flex flex-wrap gap-2 pt-1">
            {interests.map((item) => (
              <span
                key={item}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-200"
              >
                <span>{item}</span>
                <button
                  type="button"
                  onClick={() => handleRemoveInterest(item)}
                  aria-label={`Remove ${item}`}
                  className="text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Additional Preferences */}
      <div className="space-y-1.5">
        <label
          htmlFor="pers-additional"
          className="block text-sm font-medium text-slate-800 dark:text-slate-200"
        >
          {t.personalization.additionalPrefsLabel}
        </label>
        <textarea
          id="pers-additional"
          rows={3}
          maxLength={500}
          value={additionalPrefs}
          onChange={(e) => setAdditionalPrefs(e.target.value)}
          placeholder={t.personalization.additionalPrefsPlaceholder}
          className="w-full px-3.5 py-2.5 text-sm rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 resize-y"
        />
      </div>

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

      <div>
        <button
          type="submit"
          disabled={saving}
          className="px-5 py-2.5 min-h-[42px] text-sm font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 disabled:opacity-50 transition-colors cursor-pointer"
        >
          {saving ? t.common.saving : t.common.save}
        </button>
      </div>
    </form>
  );
}
