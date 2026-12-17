import type { Session, User } from '@supabase/supabase-js';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  getInitialSession,
  signOutUser,
  subscribeToAuthChanges,
} from '../services/authService';
import { fetchMyProfile, updateMyProfile } from '../services/profileService';
import {
  getSupabaseConfigIssue,
  isSupabaseConfiguredClient,
  type SupabaseConfigIssue,
} from '../services/supabaseClient';
import type { ProfileUpdatePayload, UserProfile } from '../types/profile';
import { LanguageContext } from './LanguageContext';
import { ThemeContext } from './ThemeContext';

interface AuthContextValue {
  user: User | null;
  session: Session | null;
  profile: UserProfile | null;
  profileError: string | null;
  loading: boolean;
  profileLoading: boolean;
  supabaseConfigured: boolean;
  configIssue: SupabaseConfigIssue;
  isPasswordRecovery: boolean;
  clearPasswordRecovery: () => void;
  retryConfigCheck: () => Promise<boolean>;
  refreshProfile: () => Promise<void>;
  updateProfile: (payload: ProfileUpdatePayload) => Promise<UserProfile>;
  signOut: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const themeCtx = useContext(ThemeContext);
  const langCtx = useContext(LanguageContext);

  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [profileLoading, setProfileLoading] = useState<boolean>(false);
  const [supabaseConfigured, setSupabaseConfigured] = useState<boolean>(false);
  const [configIssue, setConfigIssue] = useState<SupabaseConfigIssue>(null);
  const [isPasswordRecovery, setIsPasswordRecovery] = useState<boolean>(false);

  const setThemeFn = themeCtx?.setTheme;
  const setLanguageFn = langCtx?.setLanguage;

  const applyProfilePreferences = useCallback(
    (loaded: UserProfile) => {
      if (setThemeFn && loaded.theme) {
        setThemeFn(loaded.theme);
      }
      if (setLanguageFn && loaded.language) {
        setLanguageFn(loaded.language);
      }
    },
    [setThemeFn, setLanguageFn]
  );

  const loadProfileForSession = useCallback(
    async (activeSession: Session | null) => {
      if (!activeSession?.access_token) {
        setProfile(null);
        setProfileError(null);
        return;
      }
      setProfileLoading(true);
      setProfileError(null);
      try {
        const fetched = await fetchMyProfile(activeSession.access_token);
        setProfile(fetched);
        applyProfilePreferences(fetched);
      } catch (err) {
        setProfileError(
          err instanceof Error ? err.message : 'Unable to load user profile.'
        );
      } finally {
        setProfileLoading(false);
      }
    },
    [applyProfilePreferences]
  );

  useEffect(() => {
    let mounted = true;
    let unsubscribe = () => {};

    (async () => {
      const initial = await getInitialSession();
      if (!mounted) return;

      setSupabaseConfigured(isSupabaseConfiguredClient());
      setConfigIssue(getSupabaseConfigIssue());
      setSession(initial);
      setUser(initial?.user ?? null);

      if (initial) {
        await loadProfileForSession(initial);
      }

      if (mounted) {
        setLoading(false);
      }

      unsubscribe = subscribeToAuthChanges(async (event, nextSession) => {
        if (!mounted) return;

        if (event === 'PASSWORD_RECOVERY') {
          setIsPasswordRecovery(true);
        }

        setSession(nextSession);
        setUser(nextSession?.user ?? null);

        if (event === 'SIGNED_OUT' || !nextSession) {
          setProfile(null);
          return;
        }

        if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
          await loadProfileForSession(nextSession);
        }
      });
    })();

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, [loadProfileForSession]);

  const refreshProfile = useCallback(async () => {
    await loadProfileForSession(session);
  }, [loadProfileForSession, session]);

  const updateProfile = useCallback(
    async (payload: ProfileUpdatePayload): Promise<UserProfile> => {
      if (!session?.access_token) {
        throw new Error('Authentication required.');
      }
      const updated = await updateMyProfile(session.access_token, payload);
      setProfile(updated);
      setProfileError(null);
      applyProfilePreferences(updated);
      return updated;
    },
    [session, applyProfilePreferences]
  );

  const signOut = useCallback(async () => {
    await signOutUser();
    setSession(null);
    setUser(null);
    setProfile(null);
    setProfileError(null);
    setIsPasswordRecovery(false);
  }, []);

  const clearPasswordRecovery = useCallback(() => {
    setIsPasswordRecovery(false);
  }, []);

  const retryConfigCheck = useCallback(async (): Promise<boolean> => {
    const initial = await getInitialSession();
    const configured = isSupabaseConfiguredClient();
    setSupabaseConfigured(configured);
    setConfigIssue(getSupabaseConfigIssue());
    if (configured && initial) {
      setSession(initial);
      setUser(initial.user ?? null);
      await loadProfileForSession(initial);
    }
    return configured;
  }, [loadProfileForSession]);

  const value = useMemo(
    () => ({
      user,
      session,
      profile,
      profileError,
      loading,
      profileLoading,
      supabaseConfigured,
      configIssue,
      isPasswordRecovery,
      clearPasswordRecovery,
      retryConfigCheck,
      refreshProfile,
      updateProfile,
      signOut,
    }),
    [
      user,
      session,
      profile,
      profileError,
      loading,
      profileLoading,
      supabaseConfigured,
      configIssue,
      isPasswordRecovery,
      clearPasswordRecovery,
      retryConfigCheck,
      refreshProfile,
      updateProfile,
      signOut,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
