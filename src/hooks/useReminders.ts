import { useCallback, useEffect, useState } from 'react';
import type { MediaType } from '../types/tmdb';

const STORAGE_PREFIX = 'cineflux_reminders_v1_';

function getReminderKey(id: number, mediaType: MediaType): string {
  return `${mediaType}-${id}`;
}

function readStoredReminders(profileId: string | null): string[] {
  if (!profileId || typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${profileId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string')
      : [];
  } catch {
    return [];
  }
}

export function useReminders(profileId: string | null) {
  const [reminderKeys, setReminderKeys] = useState<string[]>(() =>
    readStoredReminders(profileId)
  );

  useEffect(() => {
    setReminderKeys(readStoredReminders(profileId));
  }, [profileId]);

  useEffect(() => {
    if (!profileId || typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(
        `${STORAGE_PREFIX}${profileId}`,
        JSON.stringify(reminderKeys)
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [profileId, reminderKeys]);

  const hasReminder = useCallback(
    (id: number, mediaType: MediaType) =>
      reminderKeys.includes(getReminderKey(id, mediaType)),
    [reminderKeys]
  );

  const toggleReminder = useCallback((id: number, mediaType: MediaType) => {
    const key = getReminderKey(id, mediaType);
    setReminderKeys((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  }, []);

  return {
    reminderKeys,
    hasReminder,
    toggleReminder,
  };
}
