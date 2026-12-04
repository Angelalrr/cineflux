import { useCallback, useEffect, useState } from 'react';
import { DEFAULT_PROFILES, type Profile } from '../types/profile';
import {
  addOrUpdateProfile,
  removeProfileById,
} from '../utils/profileHelpers';

const PROFILES_STORAGE_KEY = 'cineflux_profiles_v2';
const LEGACY_STORAGE_KEY = 'netflix_profiles_v1';

function hydrateProfile(p: Partial<Profile>, fallbackIndex: number): Profile {
  const fallback = DEFAULT_PROFILES[fallbackIndex % DEFAULT_PROFILES.length];
  return {
    id: p.id || `profile-${Date.now()}-${fallbackIndex}`,
    name: p.name || fallback.name,
    avatarUrl:
      p.avatarUrl && !p.avatarUrl.includes('wikimedia.org')
        ? p.avatarUrl
        : fallback.avatarUrl,
    avatarBg: p.avatarBg ?? fallback.avatarBg,
    language: p.language || 'Español',
    isKids: Boolean(p.isKids),
    pin:
      typeof p.pin === 'string' && /^\d{4}$/.test(p.pin) ? p.pin : undefined,
    favoriteGenres:
      Array.isArray(p.favoriteGenres) && p.favoriteGenres.length > 0
        ? p.favoriteGenres.slice(0, 3)
        : fallback.favoriteGenres,
    autoplayNext: p.autoplayNext ?? true,
    autoplayPreviews: p.autoplayPreviews ?? true,
  };
}

function readStoredProfiles(): Profile[] {
  if (typeof window === 'undefined') return DEFAULT_PROFILES;
  try {
    const raw =
      window.localStorage.getItem(PROFILES_STORAGE_KEY) ||
      window.localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!raw) return DEFAULT_PROFILES;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed.map((item, idx) => hydrateProfile(item as Partial<Profile>, idx));
    }
    return DEFAULT_PROFILES;
  } catch {
    return DEFAULT_PROFILES;
  }
}

export function useProfiles() {
  const [profiles, setProfiles] = useState<Profile[]>(() =>
    readStoredProfiles()
  );
  const [activeProfileId, setActiveProfileId] = useState<string | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        PROFILES_STORAGE_KEY,
        JSON.stringify(profiles)
      );
    } catch {
      // Ignore storage quota issues cleanly
    }
  }, [profiles]);

  const activeProfile =
    profiles.find((p) => p.id === activeProfileId) ?? null;

  const selectProfile = useCallback((id: string) => {
    setActiveProfileId(id);
  }, []);

  const signOutProfile = useCallback(() => {
    setActiveProfileId(null);
  }, []);

  const saveProfile = useCallback((profile: Profile) => {
    setProfiles((prev) => addOrUpdateProfile(prev, profile));
  }, []);

  const deleteProfile = useCallback((id: string) => {
    setProfiles((prev) => removeProfileById(prev, id));
    setActiveProfileId((curr) => (curr === id ? null : curr));
  }, []);

  return {
    profiles,
    activeProfile,
    selectProfile,
    signOutProfile,
    saveProfile,
    deleteProfile,
  };
}
