import { useCallback, useEffect, useMemo, useState } from 'react';
import type { MediaItem } from '../types/tmdb';
import {
  findWatchProgressForItem,
  getSortedContinueWatching,
  getWatchProgressKey,
  getWatchProgressStorageKey,
  parseWatchProgressStorage,
  removeWatchProgressEntry,
  upsertWatchProgress,
  watchProgressToMediaItem,
  type SaveProgressPayload,
  type WatchProgressItem,
  type WatchProgressMap,
} from '../utils/watchProgressHelpers';

function readProgressMap(profileId: string | null): WatchProgressMap {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(getWatchProgressStorageKey(profileId));
    return parseWatchProgressStorage(raw);
  } catch {
    return {};
  }
}

export function useWatchProgress(
  profileId: string | null,
  kidsMode = false
) {
  const [progressMap, setProgressMap] = useState<WatchProgressMap>(() =>
    readProgressMap(profileId)
  );

  useEffect(() => {
    setProgressMap(readProgressMap(profileId));
  }, [profileId]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(
        getWatchProgressStorageKey(profileId),
        JSON.stringify(progressMap)
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [profileId, progressMap]);

  const saveProgress = useCallback((payload: SaveProgressPayload) => {
    setProgressMap((prev) => upsertWatchProgress(prev, payload));
  }, []);

  const removeProgress = useCallback(
    (tmdbId: number, mediaType?: 'movie' | 'tv') => {
      setProgressMap((prev) => removeWatchProgressEntry(prev, tmdbId, mediaType));
    },
    []
  );

  const getProgressForItem = useCallback(
    (item: MediaItem | null | undefined): WatchProgressItem | null => {
      if (!item) return null;
      return findWatchProgressForItem(progressMap, item);
    },
    [progressMap]
  );

  const getProgressByKey = useCallback(
    (tmdbId: number, mediaType: 'movie' | 'tv'): WatchProgressItem | null => {
      return progressMap[getWatchProgressKey(tmdbId, mediaType)] ?? null;
    },
    [progressMap]
  );

  const continueWatchingEntries = useMemo(
    () => getSortedContinueWatching(progressMap, kidsMode),
    [kidsMode, progressMap]
  );

  const continueWatchingItems = useMemo(
    () => continueWatchingEntries.map(watchProgressToMediaItem),
    [continueWatchingEntries]
  );

  return {
    progressMap,
    continueWatchingEntries,
    continueWatchingItems,
    saveProgress,
    removeProgress,
    getProgressForItem,
    getProgressByKey,
  };
}
