import { ArrowRight, Lock, ShieldCheck, SlidersHorizontal, Server } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { useLanguage } from '../hooks/useLanguage';
import { PublicLayout } from '../layouts/PublicLayout';

const HERO_IMAGE = '/src/assets/images/genic_hero_workspace_1797538866734.jpg';
const PRIVACY_IMAGE = '/src/assets/images/genic_privacy_vault_1797538866155.jpg';

export function LandingPage() {
  const { user } = useAuth();
  const { t } = useLanguage();
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [privacyImgFailed, setPrivacyImgFailed] = useState(false);

  return (
    <PublicLayout>
      {/* Hero Section */}
      <section className="max-w-6xl mx-auto px-6 pt-14 pb-20 lg:pt-20 lg:pb-24">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-between space-y-8">
            <div className="space-y-6">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400 tracking-wide">
                GENIC <span aria-hidden="true">·</span> {t.common.phaseOneReady}
              </p>

              <h1
                className="font-display font-bold tracking-tight text-slate-950 dark:text-white leading-[1.08]"
                style={{ fontSize: 'clamp(2.25rem, 4vw, 3.5rem)', textWrap: 'balance' }}
              >
                {t.landing.heroTitle}
              </h1>

              <p className="text-base lg:text-lg text-slate-600 dark:text-slate-300 leading-relaxed max-w-xl">
                {t.landing.heroSubtitle}
              </p>
            </div>

            <div className="space-y-5">
              <div className="flex flex-wrap items-center gap-3">
                <Link
                  to={user ? '/app' : '/signup'}
                  className="inline-flex items-center justify-center gap-2 px-6 py-3 min-h-[44px] text-sm font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                >
                  <span>{user ? t.nav.openWorkspace : t.landing.heroPrimaryCta}</span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </Link>

                {!user && (
                  <Link
                    to="/signin"
                    className="inline-flex items-center justify-center px-6 py-3 min-h-[44px] text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/70 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                  >
                    {t.landing.heroSecondaryCta}
                  </Link>
                )}
              </div>

              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed max-w-lg">
                {t.landing.heroCaption}
              </p>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="h-full min-h-[280px] lg:min-h-[420px] rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-900">
              {!heroImgFailed ? (
                <img
                  src={HERO_IMAGE}
                  alt="GENIC minimalist personal workspace"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full min-h-[280px] flex flex-col items-center justify-center p-8 bg-gradient-to-br from-slate-900 via-[#0F172A] to-indigo-950 text-slate-200">
                  <ShieldCheck className="w-8 h-8 text-blue-400 mb-3" />
                  <p className="font-display text-lg font-semibold">GENIC</p>
                  <p className="text-xs text-slate-400 mt-1">{t.common.tagline}</p>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Capabilities Overview */}
      <section
        id="capabilities"
        className="border-t border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0E1525]"
      >
        <div className="max-w-6xl mx-auto px-6 py-20 lg:py-24 space-y-12">
          <div className="max-w-2xl space-y-3">
            <h2
              className="font-display text-2xl lg:text-3xl font-semibold tracking-tight text-slate-950 dark:text-white"
              style={{ textWrap: 'balance' }}
            >
              {t.landing.featuresHeading}
            </h2>
            <p className="text-base text-slate-600 dark:text-slate-300 leading-relaxed">
              {t.landing.featuresIntro}
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <article className="lg:col-span-2 p-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#111827] flex flex-col justify-between gap-6">
              <div className="space-y-3">
                <p className="text-xs font-medium text-blue-700 dark:text-blue-400">
                  {t.common.phaseOneReady}
                </p>
                <h3 className="font-display text-xl font-semibold text-slate-950 dark:text-white">
                  {t.landing.featureIdentityTitle}
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
                  {t.landing.featureIdentityDesc}
                </p>
              </div>
              <div className="pt-4 border-t border-slate-200/80 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2">
                <span>Supabase Auth</span>
                <span aria-hidden="true">·</span>
                <span>user_profiles</span>
                <span aria-hidden="true">·</span>
                <span>EN / RW / FR / SW</span>
                <span aria-hidden="true">·</span>
                <span>Light / Dark / System</span>
              </div>
            </article>

            <article className="p-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] flex flex-col justify-between gap-6">
              <div className="space-y-3">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {t.common.comingSoon}
                </p>
                <h3 className="font-display text-lg font-semibold text-slate-950 dark:text-white">
                  {t.landing.featureAssistantTitle}
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  {t.landing.featureAssistantDesc}
                </p>
              </div>
              <div className="pt-4 border-t border-slate-200/80 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                conversations <span aria-hidden="true">·</span> messages{' '}
                <span aria-hidden="true">·</span> user_memories
              </div>
            </article>

            <article className="lg:col-span-3 p-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] flex flex-col md:flex-row md:items-center justify-between gap-6">
              <div className="space-y-2 max-w-2xl">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {t.common.comingSoon}
                </p>
                <h3 className="font-display text-lg font-semibold text-slate-950 dark:text-white">
                  {t.landing.featureFinanceTitle}
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  {t.landing.featureFinanceDesc}
                </p>
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 shrink-0 font-mono">
                financial_accounts · budgets · savings_goals
              </div>
            </article>
          </div>
        </div>
      </section>

      {/* Privacy & Security Section */}
      <section
        id="security"
        className="border-t border-slate-200 dark:border-slate-800/80"
      >
        <div className="max-w-6xl mx-auto px-6 py-20 lg:py-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <div className="lg:col-span-5">
              <div className="h-full min-h-[260px] rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-900">
                {!privacyImgFailed ? (
                  <img
                    src={PRIVACY_IMAGE}
                    alt="Architectural layered glass representing data isolation"
                    referrerPolicy="no-referrer"
                    onError={() => setPrivacyImgFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full min-h-[260px] flex flex-col items-center justify-center p-8 bg-slate-900 text-slate-200">
                    <Lock className="w-8 h-8 text-indigo-400 mb-3" />
                    <p className="font-display text-base font-semibold">
                      Row Level Security
                    </p>
                  </div>
                )}
              </div>
            </div>

            <div className="lg:col-span-7 flex flex-col justify-center space-y-8">
              <div className="space-y-3">
                <h2
                  className="font-display text-2xl lg:text-3xl font-semibold tracking-tight text-slate-950 dark:text-white"
                  style={{ textWrap: 'balance' }}
                >
                  {t.landing.securityHeading}
                </h2>
                <p className="text-base text-slate-600 dark:text-slate-300 leading-relaxed">
                  {t.landing.securityBody}
                </p>
              </div>

              <div className="divide-y divide-slate-200 dark:divide-slate-800 border-t border-b border-slate-200 dark:border-slate-800">
                <div className="py-4 flex items-start gap-4">
                  <Lock className="w-5 h-5 text-blue-600 dark:text-blue-400 mt-0.5 shrink-0" />
                  <div className="space-y-1">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {t.landing.securityPoint1Title}
                    </h3>
                    <p className="text-sm text-slate-600 dark:text-slate-400">
                      {t.landing.securityPoint1Desc}
                    </p>
                  </div>
                </div>

                <div className="py-4 flex items-start gap-4">
                  <SlidersHorizontal className="w-5 h-5 text-indigo-600 dark:text-indigo-400 mt-0.5 shrink-0" />
                  <div className="space-y-1">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {t.landing.securityPoint2Title}
                    </h3>
                    <p className="text-sm text-slate-600 dark:text-slate-400">
                      {t.landing.securityPoint2Desc}
                    </p>
                  </div>
                </div>

                <div className="py-4 flex items-start gap-4">
                  <Server className="w-5 h-5 text-blue-600 dark:text-blue-400 mt-0.5 shrink-0" />
                  <div className="space-y-1">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {t.landing.securityPoint3Title}
                    </h3>
                    <p className="text-sm text-slate-600 dark:text-slate-400">
                      {t.landing.securityPoint3Desc}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Architecture & CTA */}
      <section
        id="architecture"
        className="border-t border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0E1525]"
      >
        <div className="max-w-6xl mx-auto px-6 py-20">
          <div className="p-8 lg:p-12 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111827] flex flex-col lg:flex-row lg:items-center justify-between gap-8">
            <div className="space-y-2 max-w-xl">
              <h2 className="font-display text-2xl font-semibold tracking-tight text-slate-950 dark:text-white">
                {t.landing.ctaHeading}
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {t.landing.ctaBody}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <Link
                to={user ? '/app' : '/signup'}
                className="inline-flex items-center justify-center gap-2 px-6 py-3 min-h-[44px] text-sm font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                <span>{user ? t.nav.openWorkspace : t.common.getStarted}</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </Link>
            </div>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}
