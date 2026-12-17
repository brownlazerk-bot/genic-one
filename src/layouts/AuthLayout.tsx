import type { ReactNode } from 'react';
import { BrandLogo } from '../components/BrandLogo';
import { LanguageSelector } from '../components/LanguageSelector';
import { ThemeSelector } from '../components/ThemeSelector';

export function AuthLayout({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 dark:bg-[#0B1120] dark:text-slate-100">
      <header className="px-6 py-4 flex items-center justify-between gap-4 border-b border-slate-200/70 dark:border-slate-800/70">
        <BrandLogo to="/" />
        <div className="flex items-center gap-3">
          <LanguageSelector />
          <ThemeSelector compact />
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-md bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-8 shadow-xs">
          <div className="space-y-2 mb-7">
            <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              {title}
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              {subtitle}
            </p>
          </div>
          {children}
        </div>
      </main>
    </div>
  );
}
