import { useCallback, useEffect, useState } from 'react';
import type { MediaItem } from '../types/tmdb';
import { inferMediaType } from '../utils/mediaHelpers';

function getStorageKey(profileId: string | null): string {
  return profileId ? `myList_${profileId}` : 'myList_default';
}

function readStoredList(profileId: string | null): MediaItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(getStorageKey(profileId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as MediaItem[]) : [];
  } catch {
    return [];
  }
}

export function useMyList(profileId: string | null) {
  const [myList, setMyList] = useState<MediaItem[]>(() =>
    readStoredList(profileId)
  );

  // Reload independent list whenever active profile switches
  useEffect(() => {
    setMyList(readStoredList(profileId));
  }, [profileId]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        getStorageKey(profileId),
        JSON.stringify(myList)
      );
    } catch {
      // Ignore storage quota errors cleanly
    }
  }, [myList, profileId]);

  const isInMyList = useCallback(
    (id: number, mediaType?: 'movie' | 'tv') => {
      return myList.some((entry) => {
        if (entry.id !== id) return false;
        if (!mediaType) return true;
        return inferMediaType(entry) === mediaType;
      });
    },
    [myList]
  );

  const toggleMyList = useCallback((item: MediaItem) => {
    const targetType = inferMediaType(item);
    setMyList((prev) => {
      const exists = prev.some(
        (entry) => entry.id === item.id && inferMediaType(entry) === targetType
      );
      if (exists) {
        return prev.filter(
          (entry) => !(entry.id === item.id && inferMediaType(entry) === targetType)
        );
      }
      return [{ ...item, media_type: targetType }, ...prev];
    });
  }, []);

  return { myList, isInMyList, toggleMyList };
}
