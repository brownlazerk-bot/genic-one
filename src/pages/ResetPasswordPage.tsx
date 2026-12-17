import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { PasswordInput } from '../components/PasswordInput';
import { SupabaseConfigBanner } from '../components/SupabaseConfigBanner';
import { useAuth } from '../hooks/useAuth';
import { useLanguage } from '../hooks/useLanguage';
import { AuthLayout } from '../layouts/AuthLayout';
import { updateUserPassword } from '../services/authService';
import { validatePassword } from '../utilities/validation';

export function ResetPasswordPage() {
  const { t } = useLanguage();
  const { user, loading, supabaseConfigured, clearPasswordRecovery } = useAuth();
  const navigate = useNavigate();

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!user) {
      setErrorMsg(t.auth.errors.genericAuth);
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
      const { error } = await updateUserPassword(password);
      if (error) {
        setErrorMsg(
          error === 'SUPABASE_NOT_CONFIGURED' ? t.auth.errors.configMissing : error
        );
        return;
      }

      clearPasswordRecovery();
      setSuccessMsg(t.auth.success.passwordUpdated);
      setTimeout(() => {
        navigate('/app', { replace: true });
      }, 1200);
    } catch {
      setErrorMsg(t.auth.errors.genericAuth);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout title={t.auth.resetTitle} subtitle={t.auth.resetSubtitle}>
      <SupabaseConfigBanner />

      {!loading && supabaseConfigured && !user ? (
        <div className="space-y-4">
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            {t.auth.forgotSubtitle}
          </div>
          <Link
            to="/forgot-password"
            className="w-full inline-flex items-center justify-center min-h-[44px] px-4 py-2.5 text-sm font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 transition-colors"
          >
            {t.auth.sendResetButton}
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <PasswordInput
            id="reset-password"
            label={t.auth.passwordLabel}
            autoComplete="new-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={t.auth.passwordPlaceholder}
            hint={t.auth.passwordHint}
          />

          <PasswordInput
            id="reset-confirm"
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
            disabled={submitting || !supabaseConfigured || loading}
            className="w-full min-h-[44px] px-4 py-2.5 text-sm font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            {submitting ? t.auth.updatingPassword : t.auth.updatePasswordButton}
          </button>
        </form>
      )}

      <div className="mt-6 pt-5 border-t border-slate-200 dark:border-slate-800 text-center">
        <Link
          to="/signin"
          className="text-sm font-medium text-blue-600 dark:text-blue-400 hover:underline"
        >
          {t.auth.backToSignIn}
        </Link>
      </div>
    </AuthLayout>
  );
}
