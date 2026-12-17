import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { PasswordInput } from '../components/PasswordInput';
import { SupabaseConfigBanner } from '../components/SupabaseConfigBanner';
import { useAuth } from '../hooks/useAuth';
import { useLanguage } from '../hooks/useLanguage';
import { AuthLayout } from '../layouts/AuthLayout';
import { signUpWithEmail } from '../services/authService';
import {
  isValidEmail,
  sanitizeDisplayName,
  validatePassword,
} from '../utilities/validation';

export function SignUpPage() {
  const { t } = useLanguage();
  const { supabaseConfigured } = useAuth();
  const navigate = useNavigate();

  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const cleanedName = sanitizeDisplayName(displayName);
    if (!cleanedName) {
      setErrorMsg(t.auth.errors.displayNameRequired);
      return;
    }

    if (!isValidEmail(email)) {
      setErrorMsg(t.auth.errors.invalidEmail);
      return;
    }

    const pwCheck = validatePassword(password);
    if (!pwCheck.valid) {
      setErrorMsg(
        pwCheck.reason === 'min_length'
          ? t.auth.errors.passwordLength
          : t.auth.errors.passwordComplexity
      );
      return;
    }

    if (password !== confirmPassword) {
      setErrorMsg(t.auth.errors.passwordMismatch);
      return;
    }

    setSubmitting(true);
    try {
      const { user, session, error } = await signUpWithEmail({
        email,
        password,
        displayName: cleanedName,
      });

      if (error) {
        setErrorMsg(
          error === 'SUPABASE_NOT_CONFIGURED' ? t.auth.errors.configMissing : error
        );
        return;
      }

      if (session) {
        navigate('/onboarding', { replace: true });
        return;
      }

      if (user) {
        setSuccessMsg(t.auth.success.accountCreated);
      }
    } catch {
      setErrorMsg(t.auth.errors.genericAuth);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout title={t.auth.signUpTitle} subtitle={t.auth.signUpSubtitle}>
      <SupabaseConfigBanner />

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div className="space-y-1.5">
          <label
            htmlFor="signup-name"
            className="block text-sm font-medium text-slate-800 dark:text-slate-200"
          >
            {t.auth.displayNameLabel}
          </label>
          <input
            id="signup-name"
            type="text"
            autoComplete="name"
            required
            maxLength={80}
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder={t.auth.displayNamePlaceholder}
            className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-lg bg-white dark:bg-slate-900/90 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 border border-slate-300 dark:border-slate-700 hover:border-slate-400 dark:hover:border-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 transition-colors"
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="signup-email"
            className="block text-sm font-medium text-slate-800 dark:text-slate-200"
          >
            {t.auth.emailLabel}
          </label>
          <input
            id="signup-email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder={t.auth.emailPlaceholder}
            className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-lg bg-white dark:bg-slate-900/90 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 border border-slate-300 dark:border-slate-700 hover:border-slate-400 dark:hover:border-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 transition-colors"
          />
        </div>

        <PasswordInput
          id="signup-password"
          label={t.auth.passwordLabel}
          autoComplete="new-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder={t.auth.passwordPlaceholder}
          hint={t.auth.passwordHint}
        />

        <PasswordInput
          id="signup-confirm"
          label={t.auth.confirmPasswordLabel}
          autoComplete="new-password"
          required
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          placeholder={t.auth.confirmPasswordPlaceholder}
        />

        {errorMsg && (
          <div
            role="alert"
            className="p-3.5 rounded-lg border border-red-300 dark:border-red-500/40 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300 leading-relaxed"
          >
            {errorMsg}
          </div>
        )}

        {successMsg && (
          <div
            role="status"
            className="p-3.5 rounded-lg border border-emerald-300 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/40 text-xs text-emerald-800 dark:text-emerald-200 leading-relaxed"
          >
            {successMsg}
          </div>
        )}

        <button
          type="submit"
          disabled={submitting || !supabaseConfigured}
          className="w-full min-h-[44px] px-4 py-2.5 text-sm font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
        >
          {submitting ? t.auth.creatingAccount : t.auth.signUpButton}
        </button>
      </form>

      <div className="mt-6 pt-5 border-t border-slate-200 dark:border-slate-800 text-center text-sm text-slate-600 dark:text-slate-400">
        {t.auth.hasAccountPrompt}{' '}
        <Link
          to="/signin"
          className="font-medium text-blue-600 dark:text-blue-400 hover:underline"
        >
          {t.common.signIn}
        </Link>
      </div>
    </AuthLayout>
  );
}
