import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  Bell,
  Bookmark,
  Check,
  Clock,
  Info,
  Play,
  Sparkles,
  UserCheck,
  X,
} from 'lucide-react';
import type { MediaItem, MediaType } from '../types/tmdb';
import type { Profile } from '../types/profile';
import { fetchMediaDetails, getImageUrl } from '../services/tmdb';
import { getMediaTitle, inferMediaType } from '../utils/mediaHelpers';
import { resolveAvatarBgColor } from '../utils/profileHelpers';
import {
  formatRemainingMinutes,
  getWatchProgressKey,
  type WatchProgressMap,
} from '../utils/watchProgressHelpers';
import { ProfileAvatarImg } from './WhoIsWatching';
import { MovieCard } from './MovieCard';

type HubTab = 'todo' | 'continuar' | 'lista' | 'recordatorios' | 'recomendados';

interface MyCinefluxHubProps {
  profile: Profile;
  myList: MediaItem[];
  continueWatchingItems: MediaItem[];
  progressMap: WatchProgressMap;
  reminderKeys: string[];
  catalogPool: MediaItem[];
  recommendedItems: MediaItem[];
  genreMap: Record<number, string>;
  isInMyList: (id: number, mediaType?: MediaType) => boolean;
  onToggleMyList: (item: MediaItem) => void;
  onToggleReminder: (id: number, mediaType: MediaType) => void;
  onRemoveProgress: (tmdbId: number, mediaType?: MediaType) => void;
  onPlay: (item: MediaItem) => void;
  onMoreInfo: (item: MediaItem) => void;
  onOpenEpisodes?: (item: MediaItem) => void;
  onBackHome: () => void;
}

const HUB_TABS: Array<{ id: HubTab; label: string }> = [
  { id: 'todo', label: 'Vista general' },
  { id: 'continuar', label: 'Continuar viendo' },
  { id: 'lista', label: 'Mi lista' },
  { id: 'recordatorios', label: 'Recordatorios' },
  { id: 'recomendados', label: 'Para ti' },
];

function parseReminderKey(key: string): { mediaType: MediaType; id: number } | null {
  const match = /^(movie|tv)-(\d+)$/.exec(key);
  if (!match) return null;
  return {
    mediaType: match[1] as MediaType,
    id: Number(match[2]),
  };
}

export function MyCinefluxHub({
  profile,
  myList,
  continueWatchingItems,
  progressMap,
  reminderKeys,
  catalogPool,
  recommendedItems,
  genreMap,
  isInMyList,
  onToggleMyList,
  onToggleReminder,
  onRemoveProgress,
  onPlay,
  onMoreInfo,
  onOpenEpisodes,
  onBackHome,
}: MyCinefluxHubProps) {
  const [activeTab, setActiveTab] = useState<HubTab>('todo');
  const [fetchedReminderItems, setFetchedReminderItems] = useState<
    Record<string, MediaItem>
  >({});

  const haloColor =
    resolveAvatarBgColor(profile.avatarUrl, profile.avatarBg) ||
    'rgba(229, 9, 20, 0.72)';

  const poolByKey = useMemo(() => {
    const map = new Map<string, MediaItem>();
    for (const item of catalogPool) {
      map.set(`${inferMediaType(item)}-${item.id}`, item);
    }
    for (const item of myList) {
      map.set(`${inferMediaType(item)}-${item.id}`, item);
    }
    return map;
  }, [catalogPool, myList]);

  // Fetch any reminder items missing from in-memory catalog pool
  useEffect(() => {
    const missing = reminderKeys
      .filter((key) => !poolByKey.has(key) && !fetchedReminderItems[key])
      .map((key) => ({ key, parsed: parseReminderKey(key) }))
      .filter(
        (entry): entry is { key: string; parsed: { mediaType: MediaType; id: number } } =>
          Boolean(entry.parsed)
      );

    if (missing.length === 0) return;

    let cancelled = false;
    Promise.allSettled(
      missing.map(({ key, parsed }) =>
        fetchMediaDetails(parsed.id, parsed.mediaType).then((details) => ({
          key,
          details,
        }))
      )
    ).then((results) => {
      if (cancelled) return;
      const additions: Record<string, MediaItem> = {};
      for (const res of results) {
        if (res.status === 'fulfilled') {
          additions[res.value.key] = res.value.details;
        }
      }
      if (Object.keys(additions).length > 0) {
        setFetchedReminderItems((prev) => ({ ...prev, ...additions }));
      }
    });

    return () => {
      cancelled = true;
    };
  }, [fetchedReminderItems, poolByKey, reminderKeys]);

  const reminderItems = useMemo(() => {
    const out: MediaItem[] = [];
    for (const key of reminderKeys) {
      const found = poolByKey.get(key) ?? fetchedReminderItems[key];
      if (found) out.push(found);
    }
    return out;
  }, [fetchedReminderItems, poolByKey, reminderKeys]);

  const curatedRecommendations = useMemo(() => {
    const excluded = new Set(
      myList.map((item) => `${inferMediaType(item)}-${item.id}`)
    );
    const base = recommendedItems.length > 0 ? recommendedItems : catalogPool;
    const filtered = base.filter(
      (item) => !excluded.has(`${inferMediaType(item)}-${item.id}`)
    );
    return (filtered.length > 0 ? filtered : base).slice(0, 10);
  }, [catalogPool, myList, recommendedItems]);

  const showSection = (tab: Exclude<HubTab, 'todo'>) =>
    activeTab === 'todo' || activeTab === tab;

  return (
    <section
      aria-label={`Mi CINEFLUX de ${profile.name}`}
      className="min-h-screen bg-[#141414] pt-[92px] pb-20 px-[4%] relative overflow-hidden"
    >
      {/* Subtle Ambient Halo Behind Hub Header */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-0 inset-x-0 h-[360px] opacity-30 blur-[100px]"
        style={{
          background: `radial-gradient(ellipse 60% 70% at 50% 0%, ${haloColor}, transparent 75%)`,
        }}
      />

      <div className="relative z-10 max-w-[1380px] mx-auto space-y-10">
        {/* Centered Profile Header */}
        <motion.header
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
          className="flex flex-col items-center text-center pt-2 pb-6 border-b border-white/[0.08]"
        >
          <div className="relative mb-4">
            <div
              aria-hidden="true"
              className="absolute -inset-3 rounded-[16px] blur-2xl opacity-55 pointer-events-none"
              style={{ background: haloColor }}
            />
            <div className="relative w-24 h-24 md:w-28 md:h-28 rounded-[10px] overflow-hidden ring-2 ring-white/25 shadow-[0_20px_48px_rgba(0,0,0,0.85)] bg-[#222222]">
              <ProfileAvatarImg
                src={profile.avatarUrl}
                name={profile.name}
                bgColor={profile.avatarBg}
              />
            </div>
          </div>

          <div className="flex items-center justify-center gap-2.5 flex-wrap">
            <UserCheck className="w-5 h-5 text-[#E50914]" />
            <h1 className="text-[28px] md:text-[38px] font-extrabold text-white tracking-[-0.025em]">
              Mi CINEFLUX · {profile.name}
            </h1>
            {profile.isKids && (
              <span className="px-2 py-0.5 text-[10px] font-black tracking-wider bg-gradient-to-r from-[#00A8E8] to-[#0071EB] text-white rounded-[3px]">
                NIÑOS
              </span>
            )}
          </div>

          {/* Clean Tabular Summary Metrics (no emojis, no bubbly pills) */}
          <div className="mt-4 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-[13px] md:text-[14px] text-[#B3B3B3] tabular-nums">
            <span className="inline-flex items-baseline gap-1.5">
              <strong className="text-white font-bold">{myList.length}</strong>
              <span>en Mi lista</span>
            </span>
            <span className="text-white/20" aria-hidden="true">
              |
            </span>
            <span className="inline-flex items-baseline gap-1.5">
              <strong className="text-white font-bold">
                {continueWatchingItems.length}
              </strong>
              <span>en progreso</span>
            </span>
            <span className="text-white/20" aria-hidden="true">
              |
            </span>
            <span className="inline-flex items-baseline gap-1.5">
              <strong className="text-white font-bold">
                {reminderKeys.length}
              </strong>
              <span>
                {reminderKeys.length === 1 ? 'recordatorio' : 'recordatorios'}
              </span>
            </span>
          </div>

          {/* Glassmorphic Filter Tabs with layoutId indicator */}
          <div
            role="tablist"
            aria-label="Secciones de Mi CINEFLUX"
            className="mt-6 inline-flex flex-wrap items-center justify-center gap-1.5 p-1.5 rounded-[8px] bg-white/[0.04] backdrop-blur-md ring-1 ring-white/10"
          >
            {HUB_TABS.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setActiveTab(tab.id)}
                  className={`relative px-3.5 py-1.5 rounded-[6px] text-[13px] font-semibold cursor-pointer transition-colors ${
                    isActive ? 'text-white' : 'text-[#B3B3B3] hover:text-white'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="mi-cineflux-tab"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-[6px] bg-white/15 ring-1 ring-white/20 shadow-sm"
                    />
                  )}
                  <span className="relative z-10">{tab.label}</span>
                </button>
              );
            })}
          </div>
        </motion.header>

        {/* Section 1: Continuar viendo */}
        {showSection('continuar') && (
          <motion.section
            initial={{ opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.1 }}
            transition={{ duration: 0.36, ease: [0.22, 1, 0.36, 1] }}
            className="rounded-[8px] bg-white/[0.03] ring-1 ring-white/[0.08] p-5 md:p-6"
          >
            <div className="flex items-center justify-between gap-3 mb-5">
              <div className="flex items-center gap-2.5">
                <Clock className="w-5 h-5 text-[#E50914]" />
                <h2 className="text-[19px] md:text-[22px] font-bold text-white">
                  Continuar viendo
                </h2>
              </div>
              <span className="text-[12px] text-[#808080] tabular-nums">
                {continueWatchingItems.length} títulos
              </span>
            </div>

            {continueWatchingItems.length === 0 ? (
              <p className="text-[14px] text-[#999999] py-4">
                Aún no tienes títulos en progreso en este perfil. Reproduce cualquier película o serie para retomarla aquí.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
                {continueWatchingItems.map((item) => {
                  const mediaType = inferMediaType(item);
                  const prog =
                    progressMap[getWatchProgressKey(item.id, mediaType)];
                  const thumbUrl = getImageUrl(
                    item.backdrop_path || item.poster_path,
                    'w500'
                  );
                  const title = getMediaTitle(item);
                  const remaining = prog
                    ? formatRemainingMinutes(prog.currentTime, prog.duration)
                    : null;

                  return (
                    <div
                      key={`hub-continue-${mediaType}-${item.id}`}
                      className="group relative rounded-[8px] overflow-hidden bg-[#1A1A1A] ring-1 ring-white/10 hover:ring-white/25 shadow-[0_14px_32px_rgba(0,0,0,0.65)] transition-all"
                    >
                      <div
                        onClick={() => onPlay(item)}
                        className="relative aspect-video bg-[#222222] cursor-pointer overflow-hidden"
                      >
                        {thumbUrl && (
                          <img
                            src={thumbUrl}
                            alt={title}
                            loading="lazy"
                            decoding="async"
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                        )}
                        <div className="absolute inset-0 bg-gradient-to-t from-[#1A1A1A] via-black/20 to-transparent" />
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onRemoveProgress(item.id, mediaType);
                          }}
                          aria-label={`Quitar ${title} de Continuar viendo`}
                          className="absolute top-2 right-2 w-7 h-7 rounded-full bg-black/75 hover:bg-black ring-1 ring-white/25 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                        <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none">
                          <div className="w-11 h-11 rounded-full bg-white text-black flex items-center justify-center shadow-xl">
                            <Play className="w-5 h-5 fill-black ml-0.5" />
                          </div>
                        </div>
                        {prog && (
                          <div className="absolute bottom-0 inset-x-0 h-[3px] bg-white/25">
                            <div
                              className="h-full bg-[#E50914]"
                              style={{
                                width: `${Math.min(100, Math.max(0, prog.progressPercent))}%`,
                              }}
                            />
                          </div>
                        )}
                      </div>

                      <div className="p-3 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-[13px] font-bold text-white truncate">
                            {title}
                          </p>
                          <p className="text-[11px] text-[#999999] truncate tabular-nums">
                            {prog?.mediaType === 'tv' && prog.season && prog.episode
                              ? `T${prog.season}:E${prog.episode}`
                              : mediaType === 'tv'
                                ? 'Serie'
                                : 'Película'}
                            {remaining ? ` · ${remaining}` : ''}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => onMoreInfo(item)}
                          aria-label={`Detalles de ${title}`}
                          className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer shrink-0 transition-colors"
                        >
                          <Info className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </motion.section>
        )}

        {/* Section 2: Mi lista */}
        {showSection('lista') && (
          <motion.section
            initial={{ opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.1 }}
            transition={{ duration: 0.36, ease: [0.22, 1, 0.36, 1] }}
            className="rounded-[8px] bg-white/[0.03] ring-1 ring-white/[0.08] p-5 md:p-6"
          >
            <div className="flex items-center justify-between gap-3 mb-5">
              <div className="flex items-center gap-2.5">
                <Bookmark className="w-5 h-5 text-[#E50914]" />
                <h2 className="text-[19px] md:text-[22px] font-bold text-white">
                  Mi lista
                </h2>
              </div>
              <span className="text-[12px] text-[#808080] tabular-nums">
                {myList.length} títulos
              </span>
            </div>

            {myList.length === 0 ? (
              <div className="py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <p className="text-[14px] text-[#999999]">
                  Tu lista está vacía. Agrega series o películas con el botón + en cualquier título.
                </p>
                <motion.button
                  type="button"
                  whileHover={{ scale: 1.04 }}
                  whileTap={{ scale: 0.94 }}
                  onClick={onBackHome}
                  className="bg-white hover:bg-white/90 text-black font-bold text-[13px] px-5 py-2 rounded-[6px] cursor-pointer self-start shrink-0"
                >
                  Explorar catálogo
                </motion.button>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-x-2.5 gap-y-8">
                {myList.map((item, idx) => {
                  const mediaType = inferMediaType(item);
                  return (
                    <div
                      key={`hub-mylist-${mediaType}-${item.id}`}
                      className="[&>div]:!w-full hover:z-40 focus-within:z-40"
                    >
                      <MovieCard
                        item={item}
                        variant="landscape"
                        index={idx % 5}
                        total={5}
                        genreMap={genreMap}
                        inMyList={isInMyList(item.id, mediaType)}
                        eager={idx < 10}
                        onToggleMyList={onToggleMyList}
                        onPlay={onPlay}
                        onMoreInfo={onMoreInfo}
                        onOpenEpisodes={onOpenEpisodes}
                      />
                    </div>
                  );
                })}
              </div>
            )}
          </motion.section>
        )}

        {/* Section 3: Tus recordatorios */}
        {showSection('recordatorios') && (
          <motion.section
            initial={{ opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.1 }}
            transition={{ duration: 0.36, ease: [0.22, 1, 0.36, 1] }}
            className="rounded-[8px] bg-white/[0.03] ring-1 ring-white/[0.08] p-5 md:p-6"
          >
            <div className="flex items-center justify-between gap-3 mb-5">
              <div className="flex items-center gap-2.5">
                <Bell className="w-5 h-5 text-[#46D369]" />
                <h2 className="text-[19px] md:text-[22px] font-bold text-white">
                  Tus recordatorios
                </h2>
              </div>
              <span className="text-[12px] text-[#808080] tabular-nums">
                {reminderKeys.length} activos
              </span>
            </div>

            {reminderItems.length === 0 ? (
              <p className="text-[14px] text-[#999999] py-4">
                No tienes recordatorios activos todavía. Activa la campana en «Novedades populares» para seguir próximos estrenos.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {reminderItems.map((item) => {
                  const mediaType = inferMediaType(item);
                  const title = getMediaTitle(item);
                  const thumbUrl = getImageUrl(
                    item.backdrop_path || item.poster_path,
                    'w500'
                  );
                  const release = item.release_date || item.first_air_date;

                  return (
                    <div
                      key={`hub-reminder-${mediaType}-${item.id}`}
                      className="flex gap-3.5 p-3 rounded-[8px] bg-[#1A1A1A] ring-1 ring-white/10 hover:ring-white/25 transition-all items-center"
                    >
                      <div
                        onClick={() => onMoreInfo(item)}
                        className="w-28 aspect-video rounded-[6px] overflow-hidden bg-[#242424] shrink-0 cursor-pointer"
                      >
                        {thumbUrl && (
                          <img
                            src={thumbUrl}
                            alt={title}
                            loading="lazy"
                            decoding="async"
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        )}
                      </div>
                      <div className="flex-1 min-w-0 space-y-1">
                        <p className="text-[14px] font-bold text-white truncate">
                          {title}
                        </p>
                        <p className="text-[11px] text-[#999999] tabular-nums">
                          {release ? `Estreno: ${release}` : 'Próximo estreno'}
                        </p>
                        <div className="flex items-center gap-2 pt-1">
                          <motion.button
                            type="button"
                            whileTap={{ scale: 0.94 }}
                            onClick={() => onToggleReminder(item.id, mediaType)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[4px] bg-[#46D369]/15 border border-[#46D369]/60 text-[#46D369] text-[11px] font-semibold cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Activado</span>
                          </motion.button>
                          <button
                            type="button"
                            onClick={() => onMoreInfo(item)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[4px] bg-white/10 hover:bg-white/20 text-white text-[11px] font-semibold cursor-pointer"
                          >
                            <Info className="w-3.5 h-3.5" />
                            <span>Info</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </motion.section>
        )}

        {/* Section 4: Títulos recomendados para ti */}
        {showSection('recomendados') && curatedRecommendations.length > 0 && (
          <motion.section
            initial={{ opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.1 }}
            transition={{ duration: 0.36, ease: [0.22, 1, 0.36, 1] }}
            className="rounded-[8px] bg-white/[0.03] ring-1 ring-white/[0.08] p-5 md:p-6"
          >
            <div className="flex items-center justify-between gap-3 mb-5">
              <div className="flex items-center gap-2.5">
                <Sparkles className="w-5 h-5 text-[#E50914]" />
                <h2 className="text-[19px] md:text-[22px] font-bold text-white">
                  Títulos recomendados para ti
                </h2>
              </div>
              <span className="text-[12px] text-[#808080] tabular-nums">
                {curatedRecommendations.length} sugerencias
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-x-2.5 gap-y-8">
              {curatedRecommendations.map((item, idx) => {
                const mediaType = inferMediaType(item);
                return (
                  <div
                    key={`hub-rec-${mediaType}-${item.id}`}
                    className="[&>div]:!w-full hover:z-40 focus-within:z-40"
                  >
                    <MovieCard
                      item={item}
                      variant="landscape"
                      index={idx % 5}
                      total={5}
                      genreMap={genreMap}
                      inMyList={isInMyList(item.id, mediaType)}
                      onToggleMyList={onToggleMyList}
                      onPlay={onPlay}
                      onMoreInfo={onMoreInfo}
                      onOpenEpisodes={onOpenEpisodes}
                    />
                  </div>
                );
              })}
            </div>
          </motion.section>
        )}
      </div>
    </section>
  );
}
