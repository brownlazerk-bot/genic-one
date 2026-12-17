import type { AuthChangeEvent, Session, User } from '@supabase/supabase-js';
import { getSupabaseClient, initializeSupabase } from './supabaseClient';

export interface SignUpParams {
  email: string;
  password: string;
  displayName: string;
}

export interface SignInParams {
  email: string;
  password: string;
}

export async function getInitialSession(): Promise<Session | null> {
  const client = await initializeSupabase();
  if (!client) return null;
  const { data, error } = await client.auth.getSession();
  if (error) return null;
  return data.session;
}

export function subscribeToAuthChanges(
  callback: (event: AuthChangeEvent, session: Session | null) => void
): () => void {
  const client = getSupabaseClient();
  if (!client) return () => {};
  const { data } = client.auth.onAuthStateChange(callback);
  return () => {
    data.subscription.unsubscribe();
  };
}

export async function signUpWithEmail({
  email,
  password,
  displayName,
}: SignUpParams): Promise<{ user: User | null; session: Session | null; error: string | null }> {
  const client = await initializeSupabase();
  if (!client) {
    return { user: null, session: null, error: 'SUPABASE_NOT_CONFIGURED' };
  }

  const { data, error } = await client.auth.signUp({
    email: email.trim(),
    password,
    options: {
      data: {
        display_name: displayName.trim(),
      },
      emailRedirectTo: `${window.location.origin}/signin`,
    },
  });

  if (error) {
    return { user: null, session: null, error: error.message };
  }

  return {
    user: data.user,
    session: data.session,
    error: null,
  };
}

export async function signInWithEmail({
  email,
  password,
}: SignInParams): Promise<{ session: Session | null; error: string | null }> {
  const client = await initializeSupabase();
  if (!client) {
    return { session: null, error: 'SUPABASE_NOT_CONFIGURED' };
  }

  const { data, error } = await client.auth.signInWithPassword({
    email: email.trim(),
    password,
  });

  if (error) {
    return { session: null, error: error.message };
  }

  return { session: data.session, error: null };
}

export async function signOutUser(): Promise<{ error: string | null }> {
  const client = await initializeSupabase();
  if (!client) return { error: null };
  const { error } = await client.auth.signOut();
  return { error: error ? error.message : null };
}

export async function requestPasswordReset(email: string): Promise<{ error: string | null }> {
  const client = await initializeSupabase();
  if (!client) {
    return { error: 'SUPABASE_NOT_CONFIGURED' };
  }

  const { error } = await client.auth.resetPasswordForEmail(email.trim(), {
    redirectTo: `${window.location.origin}/reset-password`,
  });

  return { error: error ? error.message : null };
}

export async function updateUserPassword(newPassword: string): Promise<{ error: string | null }> {
  const client = await initializeSupabase();
  if (!client) {
    return { error: 'SUPABASE_NOT_CONFIGURED' };
  }

  const { error } = await client.auth.updateUser({
    password: newPassword,
  });

  return { error: error ? error.message : null };
}
