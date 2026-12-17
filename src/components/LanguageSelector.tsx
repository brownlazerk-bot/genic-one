import { Globe } from 'lucide-react';
import { useLanguage } from '../hooks/useLanguage';
import { SUPPORTED_LANGUAGES } from '../translations';
import type { SupportedLanguage } from '../types/profile';
import { cn } from '../utilities/cn';

interface LanguageSelectorProps {
  onSelect?: (next: SupportedLanguage) => void;
  className?: string;
}

export function LanguageSelector({ onSelect, className }: LanguageSelectorProps) {
  const { language, setLanguage, t } = useLanguage();

  const handleChange = (next: SupportedLanguage) => {
    setLanguage(next);
    if (onSelect) {
      onSelect(next);
    }
  };

  return (
    <div className={cn('relative inline-flex items-center', className)}>
      <Globe
        className="w-4 h-4 text-slate-500 dark:text-slate-400 pointer-events-none absolute left-2.5"
        aria-hidden="true"
      />
      <select
        aria-label={t.language.label}
        value={language}
        onChange={(e) => handleChange(e.target.value as SupportedLanguage)}
        className="appearance-none pl-8 pr-7 py-2 min-h-[38px] text-xs font-medium rounded-lg bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 transition-colors cursor-pointer"
      >
        {SUPPORTED_LANGUAGES.map((lang) => (
          <option key={lang.code} value={lang.code}>
            {lang.nativeLabel}
          </option>
        ))}
      </select>
      <svg
        className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2"
        viewBox="0 0 16 16"
        fill="none"
        aria-hidden="true"
      >
        <path
          d="M4 6l4 4 4-4"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}
