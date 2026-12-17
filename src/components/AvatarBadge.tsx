import { useEffect, useState } from 'react';
import { resolveAvatarDisplayUrl } from '../services/profileService';
import { cn } from '../utilities/cn';
import { getInitials } from '../utilities/validation';

interface AvatarBadgeProps {
  name: string;
  email?: string | null;
  avatarUrl?: string | null;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export function AvatarBadge({
  name,
  email,
  avatarUrl,
  size = 'md',
  className,
}: AvatarBadgeProps) {
  const [resolvedUrl, setResolvedUrl] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    let active = true;
    setImgFailed(false);
    resolveAvatarDisplayUrl(avatarUrl ?? null).then((url) => {
      if (active) setResolvedUrl(url);
    });
    return () => {
      active = false;
    };
  }, [avatarUrl]);

  const sizeClasses = {
    sm: 'w-8 h-8 text-xs',
    md: 'w-9 h-9 text-xs',
    lg: 'w-14 h-14 text-base',
  }[size];

  const initials = getInitials(name, email);

  if (resolvedUrl && !imgFailed) {
    return (
      <img
        src={resolvedUrl}
        alt={name || 'User avatar'}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={cn(
          'rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0',
          sizeClasses,
          className
        )}
      />
    );
  }

  return (
    <div
      aria-hidden="true"
      className={cn(
        'rounded-lg bg-slate-900 dark:bg-blue-600/20 text-white dark:text-blue-200 border border-slate-800 dark:border-blue-500/30 font-display font-semibold inline-flex items-center justify-center shrink-0 select-none',
        sizeClasses,
        className
      )}
    >
      {initials}
    </div>
  );
}
