import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { PasswordInput } from '../components/PasswordInput';
import { SupabaseConfigBanner } from '../components/SupabaseConfigBanner';
import { useAuth } from '../hooks/useAuth';
import { useLanguage } from '../hooks/useLanguage';
import { AuthLayout } from '../layouts/AuthLayout';
import { signInWithEmail } from '../services/authService';
import { isValidEmail } from '../utilities/validation';

export function SignInPage() {
  const { t } = useLanguage();
  const { supabaseConfigured } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!isValidEmail(email)) {
      setErrorMsg(t.auth.errors.invalidEmail);
      return;
    }

    if (!password) {
      setErrorMsg(t.auth.errors.passwordLength);
      return;
    }

    setSubmitting(true);
    try {
      const { session, error } = await signInWithEmail({ email, password });
      if (error) {
        setErrorMsg(
          error === 'SUPABASE_NOT_CONFIGURED' ? t.auth.errors.configMissing : error
        );
        return;
      }

      if (session) {
        navigate('/app', { replace: true });
      }
    } catch {
      setErrorMsg(t.auth.errors.genericAuth);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout title={t.auth.signInTitle} subtitle={t.auth.signInSubtitle}>
      <SupabaseConfigBanner />

      <form onSubmit={handleSubmit} noValidate className="space-y-5">
        <div className="space-y-1.5">
          <label
            htmlFor="signin-email"
            className="block text-sm font-medium text-slate-800 dark:text-slate-200"
          >
            {t.auth.emailLabel}
          </label>
          <input
            id="signin-email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder={t.auth.emailPlaceholder}
            className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-lg bg-white dark:bg-slate-900/90 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 border border-slate-300 dark:border-slate-700 hover:border-slate-400 dark:hover:border-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 transition-colors"
          />
        </div>

        <div className="space-y-1.5">
          <PasswordInput
            id="signin-password"
            label={t.auth.passwordLabel}
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={t.auth.passwordPlaceholder}
          />
          <div className="flex justify-end pt-1">
            <Link
              to="/forgot-password"
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
            >
              {t.auth.forgotPasswordLink}
            </Link>
          </div>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="p-3.5 rounded-lg border border-red-300 dark:border-red-500/40 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300 leading-relaxed"
          >
            {errorMsg}
          </div>
        )}

        <button
          type="submit"
          disabled={submitting || !supabaseConfigured}
          className="w-full min-h-[44px] px-4 py-2.5 text-sm font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
        >
          {submitting ? t.auth.signingIn : t.auth.signInButton}
        </button>
      </form>

      <div className="mt-6 pt-5 border-t border-slate-200 dark:border-slate-800 text-center text-sm text-slate-600 dark:text-slate-400">
        {t.auth.noAccountPrompt}{' '}
        <Link
          to="/signup"
          className="font-medium text-blue-600 dark:text-blue-400 hover:underline"
        >
          {t.common.signUp}
        </Link>
      </div>
    </AuthLayout>
  );
}
