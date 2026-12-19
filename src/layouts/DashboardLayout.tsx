import {
  Activity,
  AlarmClock,
  Bell,
  Bot,
  Brain,
  Calendar,
  CheckSquare,
  ChevronDown,
  Globe,
  Home,
  LogOut,
  Menu,
  Music2,
  Settings,
  Target,
  Wallet,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { AvatarBadge } from '../components/AvatarBadge';
import { BrandLogo } from '../components/BrandLogo';
import { LanguageSelector } from '../components/LanguageSelector';
import { MiniPlayer } from '../components/music/MiniPlayer';
import { PWAInstallButton } from '../components/pwa/PWAInstallButton';
import { ThemeSelector } from '../components/ThemeSelector';
import { useAuth } from '../hooks/useAuth';
import { useLanguage } from '../hooks/useLanguage';
import { syncNotifications } from '../services/productivityService';
import type { SupportedLanguage, ThemePreference } from '../types/profile';
import { cn } from '../utilities/cn';

interface NavEntry {
  path: string;
  label: string;
  icon: typeof Home;
  end?: boolean;
  planned?: boolean;
  badgeCount?: number;
}

export function DashboardLayout({
  pageTitle,
  children,
}: {
  pageTitle: string;
  children: ReactNode;
}) {
  const { user, session, profile, updateProfile, signOut } = useAuth();
  const { t } = useLanguage();
  const navigate = useNavigate();
  const location = useLocation();

  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const refreshUnreadNotifications = useCallback(async () => {
    if (!session?.access_token) return;
    try {
      const result = await syncNotifications(session.access_token);
      setUnreadCount(result.unreadCount);
    } catch {
      // Non-blocking if migration 004 is not yet applied
    }
  }, [session?.access_token]);

  useEffect(() => {
    refreshUnreadNotifications();
    const intervalId = window.setInterval(refreshUnreadNotifications, 45000);
    const onFocus = () => refreshUnreadNotifications();
    const onCustomSync = (ev: Event) => {
      const detail = (ev as CustomEvent<{ unreadCount?: number }>).detail;
      if (typeof detail?.unreadCount === 'number') {
        setUnreadCount(detail.unreadCount);
      } else {
        refreshUnreadNotifications();
      }
    };
    window.addEventListener('focus', onFocus);
    window.addEventListener('genic:notifications-updated', onCustomSync);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('genic:notifications-updated', onCustomSync);
    };
  }, [refreshUnreadNotifications]);

  useEffect(() => {
    setMobileNavOpen(false);
    setProfileMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setProfileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const navItems: NavEntry[] = [
    { path: '/app', label: t.nav.home, icon: Home, end: true },
    { path: '/app/assistant', label: t.nav.assistant, icon: Bot },
    { path: '/app/tasks', label: t.nav.tasks, icon: CheckSquare },
    { path: '/app/calendar', label: t.nav.calendar, icon: Calendar },
    { path: '/app/reminders', label: t.nav.reminders, icon: AlarmClock },
    {
      path: '/app/notifications',
      label: t.nav.notifications,
      icon: Bell,
      badgeCount: unreadCount,
    },
    { path: '/app/memory', label: t.nav.memory, icon: Brain },
    { path: '/app/finance', label: t.nav.finance, icon: Wallet },
    { path: '/app/music', label: t.nav.music, icon: Music2 },
    { path: '/app/browser', label: t.nav.browser, icon: Globe },
    { path: '/app/goals', label: t.nav.goals, icon: Target },
    { path: '/app/activity', label: t.nav.activity, icon: Activity },
    { path: '/app/settings', label: t.nav.settings, icon: Settings },
  ];

  const displayName =
    profile?.display_name ||
    (typeof user?.user_metadata?.display_name === 'string'
      ? user.user_metadata.display_name
      : '') ||
    user?.email?.split('@')[0] ||
    'GENIC User';

  const handleThemePersist = async (nextTheme: ThemePreference) => {
    if (!profile) return;
    try {
      await updateProfile({ theme: nextTheme });
    } catch {
      // Theme already applied locally; server sync error is non-blocking here
    }
  };

  const handleLanguagePersist = async (nextLanguage: SupportedLanguage) => {
    if (!profile) return;
    try {
      await updateProfile({ language: nextLanguage });
    } catch {
      // Language already applied locally
    }
  };

  const handleSignOut = async () => {
    await signOut();
    navigate('/', { replace: true });
  };

  const renderNavLinks = () => (
    <nav aria-label="Workspace navigation" className="space-y-1 px-3 py-4">
      {navItems.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.path}
            to={item.path}
            end={item.end}
            className={({ isActive }) =>
              cn(
                'flex items-center justify-between gap-3 px-3 py-2.5 min-h-[42px] rounded-lg text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600',
                isActive
                  ? 'bg-slate-900 text-white dark:bg-blue-600/15 dark:text-blue-300 border border-transparent dark:border-blue-500/25'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-950 dark:hover:text-white'
              )
            }
          >
            <span className="flex items-center gap-3 min-w-0">
              <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="truncate">{item.label}</span>
            </span>
            {typeof item.badgeCount === 'number' && item.badgeCount > 0 && (
              <span className="px-2 py-0.5 text-[11px] font-semibold tabular-nums rounded-full bg-blue-600 text-white shrink-0">
                {item.badgeCount > 99 ? '99+' : item.badgeCount}
              </span>
            )}
          </NavLink>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900 dark:bg-[#0B1120] dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1525]">
        <div className="h-16 px-6 flex items-center border-b border-slate-200 dark:border-slate-800">
          <BrandLogo to="/app" />
        </div>
        <div className="flex-1 overflow-y-auto">{renderNavLinks()}</div>
        <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
          <PWAInstallButton compact className="w-full" />
          <button
            type="button"
            onClick={handleSignOut}
            className="w-full flex items-center gap-2.5 px-3 py-2 min-h-[40px] rounded-lg text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-950 dark:hover:text-white transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{t.common.signOut}</span>
          </button>
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-72 max-w-[85vw] bg-white dark:bg-[#0E1525] border-r border-slate-200 dark:border-slate-800 flex flex-col z-10">
            <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
              <BrandLogo to="/app" />
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                aria-label="Close navigation"
                className="w-10 h-10 inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto">{renderNavLinks()}</div>
            <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <LanguageSelector onSelect={handleLanguagePersist} className="w-full" />
              </div>
              <ThemeSelector onSelect={handleThemePersist} />
              <PWAInstallButton compact className="w-full" />
              <button
                type="button"
                onClick={handleSignOut}
                className="w-full flex items-center gap-2.5 px-3 py-2.5 min-h-[44px] rounded-lg text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <LogOut className="w-4 h-4 shrink-0" />
                <span>{t.common.signOut}</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 h-16 px-4 sm:px-6 lg:px-8 border-b border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-[#0B1120]/90 backdrop-blur-md flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden w-10 h-10 inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="font-display text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-100 truncate">
              {pageTitle}
            </h1>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
            <div className="hidden md:flex items-center gap-2.5">
              <LanguageSelector onSelect={handleLanguagePersist} />
              <ThemeSelector compact onSelect={handleThemePersist} />
            </div>

            <Link
              to="/app/notifications"
              aria-label={t.nav.notifications}
              className="relative w-10 h-10 inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700/90 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 inline-flex items-center justify-center rounded-full bg-blue-600 text-white text-[10px] font-bold tabular-nums">
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              )}
            </Link>

            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setProfileMenuOpen((prev) => !prev)}
                aria-expanded={profileMenuOpen}
                aria-haspopup="menu"
                className="inline-flex items-center gap-2.5 pl-1.5 pr-2.5 py-1.5 min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700/90 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                <AvatarBadge
                  name={displayName}
                  email={user?.email}
                  avatarUrl={profile?.avatar_url}
                  size="sm"
                />
                <span className="hidden sm:inline text-sm font-medium text-slate-800 dark:text-slate-200 max-w-[140px] truncate">
                  {displayName}
                </span>
                <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
              </button>

              {profileMenuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-60 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] shadow-lg py-2 z-30"
                >
                  <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800">
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {displayName}
                    </p>
                    {user?.email && (
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {user.email}
                      </p>
                    )}
                  </div>

                  <div className="py-1">
                    <Link
                      to="/app/settings"
                      role="menuitem"
                      className="flex items-center gap-2.5 px-4 py-2 text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <Settings className="w-4 h-4 text-slate-400" />
                      <span>{t.nav.settings}</span>
                    </Link>
                  </div>

                  <div className="pt-1 border-t border-slate-200 dark:border-slate-800">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={handleSignOut}
                      className="w-full flex items-center gap-2.5 px-4 py-2 text-sm text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                    >
                      <LogOut className="w-4 h-4" />
                      <span>{t.common.signOut}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-8 max-w-5xl w-full mx-auto">
          {children}
        </main>
        <MiniPlayer />
      </div>
    </div>
  );
}
