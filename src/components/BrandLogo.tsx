import { Link } from 'react-router-dom';
import { cn } from '../utilities/cn';

interface BrandLogoProps {
  to?: string;
  className?: string;
}

export function BrandLogo({ to = '/', className }: BrandLogoProps) {
  return (
    <Link
      to={to}
      className={cn(
        'inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded-md',
        className
      )}
    >
      <svg
        width="24"
        height="24"
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect
          x="2"
          y="2"
          width="20"
          height="20"
          rx="5"
          className="fill-slate-900 dark:fill-slate-100"
        />
        <path
          d="M15.5 8.5A4.75 4.75 0 0 0 8 12a4.75 4.75 0 0 0 4.75 4.75c2.2 0 3.75-1.25 4.15-3.25H12.5"
          className="stroke-white dark:stroke-slate-950"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="16.25" cy="9.25" r="1.25" className="fill-blue-500" />
      </svg>
      <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
        GENIC
      </span>
    </Link>
  );
}
