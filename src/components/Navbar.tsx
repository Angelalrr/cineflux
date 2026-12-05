import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Bell,
  Cast,
  ChevronDown,
  Lock,
  LogOut,
  Pencil,
  Search,
  Shuffle,
  X,
} from 'lucide-react';
import type { NavSection } from '../types/tmdb';
import type { Profile } from '../types/profile';
import { isValidProfilePin } from '../utils/profileHelpers';
import { CinefluxLogo } from './NetflixBrand';
import { ProfileAvatarImg } from './WhoIsWatching';

interface NavbarProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  myListCount: number;
  remindersCount?: number;
  profiles: Profile[];
  activeProfile: Profile;
  onSwitchProfile: (id: string) => void;
  onManageProfiles: () => void;
  onSignOut: () => void;
  onShufflePlay: () => void;
  castDeviceName?: string | null;
  onCastBadgeClick?: () => void;
}

const NAV_ITEMS: Array<{ id: NavSection; label: string }> = [
  { id: 'inicio', label: 'Inicio' },
  { id: 'series', label: 'Series' },
  { id: 'peliculas', label: 'Películas' },
  { id: 'novedades', label: 'Novedades populares' },
  { id: 'mi-lista', label: 'Mi CINEFLUX' },
];

export function Navbar({
  activeSection,
  onSelectSection,
  searchQuery,
  onSearchChange,
  myListCount,
  remindersCount = 0,
  profiles,
  activeProfile,
  onSwitchProfile,
  onManageProfiles,
  onSignOut,
  onShufflePlay,
  castDeviceName,
  onCastBadgeClick,
}: NavbarProps) {
  const [isScrolled, setIsScrolled] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const searchContainerRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);
  const profileHoverTimerRef = useRef<number | null>(null);
  const hoverOpenedAtRef = useRef<number>(0);

  useEffect(() => {
    const onScroll = () => {
      setIsScrolled(window.scrollY > 10);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (searchOpen) {
      const timer = window.setTimeout(() => {
        searchInputRef.current?.focus();
      }, 60);
      return () => window.clearTimeout(timer);
    }
  }, [searchOpen]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        searchContainerRef.current &&
        !searchContainerRef.current.contains(target) &&
        !searchQuery.trim()
      ) {
        setSearchOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(target)) {
        setProfileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [searchQuery]);

  const handleClearSearch = () => {
    onSearchChange('');
    setSearchOpen(false);
  };

  const openProfileMenu = () => {
    if (profileHoverTimerRef.current !== null) {
      window.clearTimeout(profileHoverTimerRef.current);
      profileHoverTimerRef.current = null;
    }
    if (!profileMenuOpen) {
      hoverOpenedAtRef.current = Date.now();
      setProfileMenuOpen(true);
    }
  };

  const handleProfileButtonClick = () => {
    if (profileMenuOpen && Date.now() - hoverOpenedAtRef.current < 450) {
      return;
    }
    setProfileMenuOpen((prev) => !prev);
  };

  const scheduleCloseProfileMenu = () => {
    profileHoverTimerRef.current = window.setTimeout(() => {
      setProfileMenuOpen(false);
    }, 180);
  };

  const showSearchField = searchOpen || Boolean(searchQuery);
  const otherProfiles = profiles.filter((p) => p.id !== activeProfile.id);

  return (
    <header
      className={`fixed top-0 left-0 right-0 z-50 h-[68px] px-[4%] flex items-center justify-between transition-all duration-300 ${
        isScrolled
          ? 'bg-[#141414]/85 backdrop-blur-md border-b border-white/[0.08] shadow-[0_12px_32px_rgba(0,0,0,0.65)]'
          : 'bg-transparent border-b border-transparent'
      }`}
      style={
        isScrolled
          ? undefined
          : {
              backgroundImage:
                'linear-gradient(180deg, rgba(0,0,0,0.75) 10%, transparent)',
            }
      }
    >
      {/* Left: Brand + Animated Nav Tabs */}
      <div className="flex items-center gap-6 lg:gap-10">
        <motion.button
          type="button"
          whileHover={{ scale: 1.04 }}
          whileTap={{ scale: 0.94 }}
          transition={{ type: 'spring', stiffness: 420, damping: 28 }}
          onClick={() => {
            onSearchChange('');
            setSearchOpen(false);
            onSelectSection('inicio');
          }}
          className="cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-white rounded-sm shrink-0"
          aria-label="CINEFLUX Inicio"
        >
          <CinefluxLogo className="h-[26px] md:h-[29px] w-auto" />
        </motion.button>

        {/* Desktop Nav with layoutId active indicator */}
        <nav aria-label="Navegación principal" className="hidden md:flex items-center gap-5">
          {NAV_ITEMS.map((item) => {
            const isActive = activeSection === item.id && !searchQuery.trim();
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSearchChange('');
                  setSearchOpen(false);
                  onSelectSection(item.id);
                }}
                className={`relative py-1.5 text-[14px] whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-white rounded-sm ${
                  isActive
                    ? 'font-bold text-white cursor-default'
                    : 'font-normal text-[#E5E5E5] hover:text-[#B3B3B3]'
                }`}
              >
                <span>{item.label}</span>
                {isActive && (
                  <motion.span
                    layoutId="active-nav-tab"
                    transition={{
                      type: 'spring',
                      stiffness: 420,
                      damping: 32,
                    }}
                    className="absolute left-0 right-0 -bottom-0.5 h-[2px] bg-[#E50914] rounded-full"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Mobile Browse Menu */}
        <div className="relative md:hidden">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className="flex items-center gap-1 text-[13px] font-semibold text-white cursor-pointer"
            aria-expanded={mobileMenuOpen}
            aria-label="Explorar secciones"
          >
            <span>Explorar</span>
            <ChevronDown className="w-4 h-4" />
          </button>
          <AnimatePresence>
            {mobileMenuOpen && (
              <motion.div
                initial={{ opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                className="absolute left-0 top-10 w-52 bg-[#141414]/95 backdrop-blur-md border border-white/15 py-2 shadow-[0_24px_60px_rgba(0,0,0,0.92)] rounded-[8px]"
              >
                {NAV_ITEMS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSearchChange('');
                      setSearchOpen(false);
                      onSelectSection(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full text-left px-4 py-2.5 text-sm transition-colors ${
                      activeSection === item.id
                        ? 'font-bold text-white bg-white/10'
                        : 'text-[#B3B3B3] hover:text-white hover:bg-white/5'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onShufflePlay();
                  }}
                  className="w-full text-left px-4 py-2.5 text-sm text-[#E5E5E5] hover:text-white hover:bg-white/5 border-t border-white/10 flex items-center gap-2"
                >
                  <Shuffle className="w-4 h-4 text-[#E50914]" />
                  <span>Reproducir algo</span>
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Right: Search + Kids Badge + Avatar Dropdown */}
      <div className="flex items-center gap-4 md:gap-5 shrink-0">
        {/* Always-Visible Desktop Search Bar + Mobile Expandable Search */}
        <div className="hidden sm:flex items-center bg-black/70 hover:bg-black/85 focus-within:bg-black/95 border border-white/25 focus-within:border-white rounded-[4px] px-3 py-1.5 w-[230px] lg:w-[290px] transition-colors">
          <Search className="w-4 h-4 text-[#B3B3B3] shrink-0" strokeWidth={2.2} />
          <input
            ref={searchInputRef}
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Buscar película o serie (sin ID)..."
            aria-label="Buscar película o serie por nombre"
            className="ml-2 w-full bg-transparent text-[13px] text-white placeholder-[#8C8C8C] focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={handleClearSearch}
              aria-label="Limpiar búsqueda"
              className="ml-1 text-[#B3B3B3] hover:text-white cursor-pointer shrink-0 transition-transform duration-150 active:scale-90"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div
          ref={searchContainerRef}
          className={`flex sm:hidden items-center overflow-hidden transition-colors duration-200 ${
            showSearchField
              ? 'bg-black/85 border border-white/85 px-2.5 py-1'
              : 'border border-transparent px-1 py-1'
          }`}
        >
          <button
            type="button"
            onClick={() => setSearchOpen((prev) => !prev)}
            className="text-white hover:text-[#B3B3B3] cursor-pointer shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-white rounded-sm transition-transform duration-150 active:scale-90"
            aria-label="Buscar títulos, personas o géneros"
          >
            <Search className="w-[20px] h-[20px]" strokeWidth={2.2} />
          </button>

          <AnimatePresence initial={false}>
            {showSearchField && (
              <motion.div
                initial={{ width: 0, opacity: 0 }}
                animate={{ width: 170, opacity: 1 }}
                exit={{ width: 0, opacity: 0 }}
                transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
                className="flex items-center overflow-hidden"
              >
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => onSearchChange(e.target.value)}
                  placeholder="Buscar película o serie..."
                  aria-label="Campo de búsqueda móvil"
                  className="ml-2 w-full bg-transparent text-[13px] text-white placeholder-[#808080] focus:outline-none"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={handleClearSearch}
                    aria-label="Limpiar búsqueda"
                    className="ml-1 text-[#B3B3B3] hover:text-white cursor-pointer shrink-0 transition-transform duration-150 active:scale-90"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Single "Reproducir algo" Smart Shuffle CTA */}
        <motion.button
          type="button"
          whileHover={{ scale: 1.04 }}
          whileTap={{ scale: 0.94 }}
          transition={{ type: 'spring', stiffness: 420, damping: 26 }}
          onClick={onShufflePlay}
          title="Reproducir algo elegido para ti"
          aria-label="Reproducir algo"
          className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[6px] bg-white/10 hover:bg-white/20 ring-1 ring-white/15 hover:ring-white/30 text-[12px] font-semibold text-white cursor-pointer transition-colors whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          <Shuffle className="w-3.5 h-3.5 text-[#E50914]" />
          <span className="hidden xl:inline">Reproducir algo</span>
        </motion.button>

        {/* Active Cast Session Pill-Free Indicator (visible only while casting to TV) */}
        {castDeviceName && onCastBadgeClick && (
          <motion.button
            type="button"
            whileHover={{ scale: 1.04 }}
            whileTap={{ scale: 0.94 }}
            onClick={onCastBadgeClick}
            aria-label={`Transmitiendo a ${castDeviceName}`}
            title={`Controlar reproducción en ${castDeviceName}`}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[6px] bg-[#38BDF8]/15 hover:bg-[#38BDF8]/25 border border-[#38BDF8]/40 text-[12px] font-bold text-[#38BDF8] cursor-pointer transition-colors shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <Cast className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden lg:inline max-w-[130px] truncate">
              {castDeviceName}
            </span>
          </motion.button>
        )}

        {/* Colorful NIÑOS Badge when Kids Profile is Active */}
        {activeProfile.isKids && (
          <span className="px-2 py-0.5 text-[11px] font-black tracking-wider bg-gradient-to-r from-[#00A8E8] via-[#0071EB] to-[#2ECC71] text-white rounded-[3px] shadow-sm select-none shrink-0">
            NIÑOS
          </span>
        )}

        {/* Notifications / Reminders Bell */}
        <motion.button
          type="button"
          whileHover={{ scale: 1.08 }}
          whileTap={{ scale: 0.9 }}
          transition={{ type: 'spring', stiffness: 420, damping: 24 }}
          onClick={() => {
            onSearchChange('');
            setSearchOpen(false);
            onSelectSection('novedades');
          }}
          aria-label="Novedades y recordatorios"
          title="Próximos estrenos y recordatorios"
          className="relative hidden sm:inline-flex text-white hover:text-[#B3B3B3] cursor-pointer transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-white rounded-sm"
        >
          <Bell className="w-[20px] h-[20px]" strokeWidth={2} />
          {remindersCount > 0 && (
            <span className="absolute -top-1.5 -right-1.5 min-w-[16px] h-[16px] px-1 rounded-full bg-[#E50914] text-[10px] font-bold text-white flex items-center justify-center tabular-nums">
              {remindersCount}
            </span>
          )}
        </motion.button>

        {/* Profile Avatar + Hover/Click Dropdown */}
        <div
          ref={profileRef}
          onMouseEnter={openProfileMenu}
          onMouseLeave={scheduleCloseProfileMenu}
          className="relative"
        >
          <button
            type="button"
            onClick={handleProfileButtonClick}
            className="flex items-center gap-2 cursor-pointer group focus:outline-none focus-visible:ring-2 focus-visible:ring-white rounded-sm"
            aria-label={`Menú de perfil (${activeProfile.name})`}
            aria-expanded={profileMenuOpen}
          >
            <div className="relative w-8 h-8 rounded-[6px] overflow-hidden bg-[#222222] ring-1 ring-white/15 shadow-sm">
              <ProfileAvatarImg
                src={activeProfile.avatarUrl}
                name={activeProfile.name}
                bgColor={activeProfile.avatarBg}
              />
            </div>
            <ChevronDown
              className={`w-4 h-4 text-white transition-transform duration-200 ${
                profileMenuOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          <AnimatePresence>
            {profileMenuOpen && (
              <motion.div
                initial={{ opacity: 0, y: -6, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -6, scale: 0.96 }}
                transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                className="absolute right-0 top-11 w-64 bg-[#141414]/95 backdrop-blur-md ring-1 ring-white/15 py-2.5 shadow-[0_24px_60px_rgba(0,0,0,0.92)] text-[13px] rounded-[8px]"
              >
                {/* Quick Switch Other Profiles */}
                {otherProfiles.length > 0 && (
                  <div className="pb-2 mb-2 border-b border-white/15">
                    {otherProfiles.map((profile) => (
                      <button
                        key={profile.id}
                        type="button"
                        onClick={() => {
                          onSearchChange('');
                          onSwitchProfile(profile.id);
                          setProfileMenuOpen(false);
                        }}
                        className="w-full px-3.5 py-2 flex items-center gap-3 text-left text-[#E5E5E5] hover:text-white hover:underline cursor-pointer"
                      >
                        <div className="w-7 h-7 rounded-[4px] overflow-hidden bg-[#222222] shrink-0">
                          <ProfileAvatarImg
                            src={profile.avatarUrl}
                            name={profile.name}
                            bgColor={profile.avatarBg}
                          />
                        </div>
                        <span className="truncate flex-1">{profile.name}</span>
                        {isValidProfilePin(profile.pin) && (
                          <Lock
                            aria-label="Protegido con PIN"
                            className="w-3.5 h-3.5 text-[#808080] shrink-0"
                          />
                        )}
                        {profile.isKids && (
                          <span className="text-[9px] font-black px-1 py-0.5 bg-[#00A8E8] text-black rounded-[2px]">
                            NIÑOS
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setProfileMenuOpen(false);
                    onManageProfiles();
                  }}
                  className="w-full px-3.5 py-2 flex items-center gap-3 text-left text-[#E5E5E5] hover:text-white hover:underline cursor-pointer"
                >
                  <Pencil className="w-4 h-4 text-[#808080]" />
                  <span>Administrar perfiles</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onSearchChange('');
                    onSelectSection('mi-lista');
                    setProfileMenuOpen(false);
                  }}
                  className="w-full px-3.5 py-2 flex items-center justify-between text-left text-[#E5E5E5] hover:text-white hover:underline cursor-pointer"
                >
                  <span>Mi CINEFLUX ({activeProfile.name})</span>
                  <span className="text-xs text-[#808080] tabular-nums">
                    {myListCount}
                  </span>
                </button>

                <div className="mt-2 pt-2 border-t border-white/15">
                  <button
                    type="button"
                    onClick={() => {
                      onSearchChange('');
                      setProfileMenuOpen(false);
                      onSignOut();
                    }}
                    className="w-full px-3.5 py-2 flex items-center justify-center gap-2 text-center text-[#E5E5E5] hover:text-white hover:underline cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5 text-[#808080]" />
                    <span>Cerrar sesión / Cambiar de perfil</span>
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </header>
  );
}
