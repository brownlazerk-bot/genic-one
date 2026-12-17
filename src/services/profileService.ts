import type { ProfileUpdatePayload, UserProfile } from '../types/profile';
import { getSupabaseClient } from './supabaseClient';

export async function fetchMyProfile(accessToken: string): Promise<UserProfile> {
  const response = await fetch('/api/profile', {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
    credentials: 'same-origin',
  });

  const body = (await response.json().catch(() => ({}))) as {
    profile?: UserProfile;
    error?: string;
  };

  if (!response.ok || !body.profile) {
    throw new Error(body.error || 'Unable to load user profile.');
  }

  return body.profile;
}

export async function updateMyProfile(
  accessToken: string,
  payload: ProfileUpdatePayload
): Promise<UserProfile> {
  const response = await fetch('/api/profile', {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    credentials: 'same-origin',
    body: JSON.stringify(payload),
  });

  const body = (await response.json().catch(() => ({}))) as {
    profile?: UserProfile;
    error?: string;
  };

  if (!response.ok || !body.profile) {
    throw new Error(body.error || 'Unable to update user profile.');
  }

  return body.profile;
}

export async function uploadAvatarFile(
  accessToken: string,
  file: File
): Promise<string> {
  const allowedTypes = ['image/png', 'image/jpeg', 'image/webp'];
  if (!allowedTypes.includes(file.type)) {
    throw new Error('Please upload a PNG, JPEG, or WebP image.');
  }
  if (file.size > 2 * 1024 * 1024) {
    throw new Error('Avatar image must be 2 MB or smaller.');
  }

  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Supabase client is not initialized.');
  }

  const prepResponse = await fetch('/api/profile/avatar-upload-url', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    credentials: 'same-origin',
    body: JSON.stringify({
      contentType: file.type,
      fileSize: file.size,
    }),
  });

  const prepBody = (await prepResponse.json().catch(() => ({}))) as {
    path?: string;
    token?: string;
    error?: string;
  };

  if (!prepResponse.ok || !prepBody.path || !prepBody.token) {
    throw new Error(prepBody.error || 'Unable to prepare avatar upload.');
  }

  const { error: uploadError } = await client.storage
    .from('avatars')
    .uploadToSignedUrl(prepBody.path, prepBody.token, file, {
      contentType: file.type,
      upsert: true,
    });

  if (uploadError) {
    throw new Error(uploadError.message || 'Avatar upload failed.');
  }

  return `avatars/${prepBody.path}`;
}

export async function resolveAvatarDisplayUrl(
  avatarValue: string | null
): Promise<string | null> {
  if (!avatarValue) return null;
  if (avatarValue.startsWith('http://') || avatarValue.startsWith('https://')) {
    return avatarValue;
  }
  if (avatarValue.startsWith('avatars/')) {
    const client = getSupabaseClient();
    if (!client) return null;
    const objectPath = avatarValue.slice('avatars/'.length);
    const { data, error } = await client.storage
      .from('avatars')
      .createSignedUrl(objectPath, 3600);
    if (error || !data?.signedUrl) return null;
    return data.signedUrl;
  }
  return null;
}
