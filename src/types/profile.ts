export type ProfileLanguage = 'Español' | 'English' | 'Português';

export interface Profile {
  id: string;
  name: string;
  avatarUrl: string;
  avatarBg?: string;
  language: ProfileLanguage;
  isKids: boolean;
  pin?: string;
  favoriteGenres: number[];
  autoplayNext: boolean;
  autoplayPreviews: boolean;
}

export type AvatarSectionId =
  | 'classics3d'
  | 'anime'
  | 'dragonball'
  | 'superheroes'
  | 'gaming'
  | 'pokemon'
  | 'disney'
  | 'rickmorty'
  | 'futurama_aang'
  | 'harrypotter';

export interface AvatarOption {
  id: string;
  label: string;
  section: AvatarSectionId;
  url: string;
  bgColor?: string;
  fit?: 'contain' | 'cover-top' | 'cover-center';
}

export interface AvatarSection {
  id: AvatarSectionId;
  title: string;
  items: AvatarOption[];
}

export interface SelectableGenre {
  id: number;
  label: string;
  tvGenreId?: number;
}

export const AVAILABLE_FAVORITE_GENRES: SelectableGenre[] = [
  { id: 28, label: 'Acción', tvGenreId: 10759 },
  { id: 12, label: 'Aventura', tvGenreId: 10759 },
  { id: 16, label: 'Animación', tvGenreId: 16 },
  { id: 35, label: 'Comedia', tvGenreId: 35 },
  { id: 80, label: 'Crimen', tvGenreId: 80 },
  { id: 99, label: 'Documental', tvGenreId: 99 },
  { id: 18, label: 'Drama', tvGenreId: 18 },
  { id: 10751, label: 'Familia', tvGenreId: 10751 },
  { id: 14, label: 'Fantasía', tvGenreId: 10765 },
  { id: 27, label: 'Terror', tvGenreId: 9648 },
  { id: 9648, label: 'Misterio', tvGenreId: 9648 },
  { id: 10749, label: 'Romance', tvGenreId: 18 },
  { id: 878, label: 'Ciencia ficción', tvGenreId: 10765 },
  { id: 53, label: 'Suspenso', tvGenreId: 80 },
];

export const CLASSIC_SMILEY_AVATARS: AvatarOption[] = [
  {
    id: 'classic-smiley',
    label: 'Smiley Clásico',
    section: 'classics3d',
    url: 'https://upload.wikimedia.org/wikipedia/commons/0/0b/Netflix-avatar.png',
    bgColor: 'linear-gradient(135deg, #0071EB 0%, #004CA3 100%)',
    fit: 'contain',
  },
];

// Pack Microsoft FluentUI Emoji 3D (fondos degradados vibrantes)
export const ANIMALS_3D_AVATARS: AvatarOption[] = [
  {
    id: '3d-gato-naranja',
    label: 'Gato Naranja',
    section: 'classics3d',
    url: 'https://icons.iconarchive.com/icons/microsoft/fluentui-emoji-3d/256/Cat-Face-3d-icon.png',
    bgColor: 'linear-gradient(135deg, #F59E0B 0%, #D97706 100%)',
    fit: 'contain',
  },
  {
    id: '3d-gato-negro',
    label: 'Gato Negro',
    section: 'classics3d',
    url: 'https://icons.iconarchive.com/icons/microsoft/fluentui-emoji-3d/256/Black-Cat-3d-icon.png',
    bgColor: 'linear-gradient(135deg, #7C3AED 0%, #4C1D95 100%)',
    fit: 'contain',
  },
  {
    id: '3d-perro',
    label: 'Perro',
    section: 'classics3d',
    url: 'https://icons.iconarchive.com/icons/microsoft/fluentui-emoji-3d/256/Dog-Face-3d-icon.png',
    bgColor: 'linear-gradient(135deg, #0071EB 0%, #0284C7 100%)',
    fit: 'contain',
  },
  {
    id: '3d-zorro',
    label: 'Zorro',
    section: 'classics3d',
    url: 'https://icons.iconarchive.com/icons/microsoft/fluentui-emoji-3d/256/Fox-3d-icon.png',
    bgColor: 'linear-gradient(135deg, #EA580C 0%, #9A3412 100%)',
    fit: 'contain',
  },
  {
    id: '3d-panda',
    label: 'Panda',
    section: 'classics3d',
    url: 'https://icons.iconarchive.com/icons/microsoft/fluentui-emoji-3d/256/Panda-3d-icon.png',
    bgColor: 'linear-gradient(135deg, #10B981 0%, #047857 100%)',
    fit: 'contain',
  },
  {
    id: '3d-leon',
    label: 'León',
    section: 'classics3d',
    url: 'https://icons.iconarchive.com/icons/microsoft/fluentui-emoji-3d/256/Lion-3d-icon.png',
    bgColor: 'linear-gradient(135deg, #F59E0B 0%, #B45309 100%)',
    fit: 'contain',
  },
  {
    id: '3d-tigre',
    label: 'Tigre',
    section: 'classics3d',
    url: 'https://icons.iconarchive.com/icons/microsoft/fluentui-emoji-3d/256/Tiger-Face-3d-icon.png',
    bgColor: 'linear-gradient(135deg, #E50914 0%, #991B1B 100%)',
    fit: 'contain',
  },
  {
    id: '3d-koala',
    label: 'Koala',
    section: 'classics3d',
    url: 'https://icons.iconarchive.com/icons/microsoft/fluentui-emoji-3d/256/Koala-3d-icon.png',
    bgColor: 'linear-gradient(135deg, #0EA5E9 0%, #0369A1 100%)',
    fit: 'contain',
  },
  {
    id: '3d-buho',
    label: 'Búho',
    section: 'classics3d',
    url: 'https://icons.iconarchive.com/icons/microsoft/fluentui-emoji-3d/256/Owl-3d-icon.png',
    bgColor: 'linear-gradient(135deg, #4F46E5 0%, #312E81 100%)',
    fit: 'contain',
  },
  {
    id: '3d-rana',
    label: 'Rana',
    section: 'classics3d',
    url: 'https://icons.iconarchive.com/icons/microsoft/fluentui-emoji-3d/256/Frog-3d-icon.png',
    bgColor: 'linear-gradient(135deg, #16A34A 0%, #14532D 100%)',
    fit: 'contain',
  },
  {
    id: '3d-oso',
    label: 'Oso',
    section: 'classics3d',
    url: 'https://icons.iconarchive.com/icons/microsoft/fluentui-emoji-3d/256/Bear-3d-icon.png',
    bgColor: 'linear-gradient(135deg, #B45309 0%, #78350F 100%)',
    fit: 'contain',
  },
  {
    id: '3d-oso-polar',
    label: 'Oso Polar',
    section: 'classics3d',
    url: 'https://icons.iconarchive.com/icons/microsoft/fluentui-emoji-3d/256/Polar-Bear-3d-icon.png',
    bgColor: 'linear-gradient(135deg, #0284C7 0%, #1E3A8A 100%)',
    fit: 'contain',
  },
  {
    id: '3d-conejo',
    label: 'Conejo',
    section: 'classics3d',
    url: 'https://icons.iconarchive.com/icons/microsoft/fluentui-emoji-3d/256/Rabbit-Face-3d-icon.png',
    bgColor: 'linear-gradient(135deg, #EC4899 0%, #9D174D 100%)',
    fit: 'contain',
  },
  {
    id: '3d-gorila',
    label: 'Gorila',
    section: 'classics3d',
    url: 'https://icons.iconarchive.com/icons/microsoft/fluentui-emoji-3d/256/Gorilla-3d-icon.png',
    bgColor: 'linear-gradient(135deg, #4B5563 0%, #1F2937 100%)',
    fit: 'contain',
  },
  {
    id: '3d-dragon',
    label: 'Dragón',
    section: 'classics3d',
    url: 'https://icons.iconarchive.com/icons/microsoft/fluentui-emoji-3d/256/Dragon-3d-icon.png',
    bgColor: 'linear-gradient(135deg, #DC2626 0%, #7F1D1D 100%)',
    fit: 'contain',
  },
  {
    id: '3d-unicornio',
    label: 'Unicornio',
    section: 'classics3d',
    url: 'https://icons.iconarchive.com/icons/microsoft/fluentui-emoji-3d/256/Unicorn-3d-icon.png',
    bgColor: 'linear-gradient(135deg, #C084FC 0%, #7E22CE 100%)',
    fit: 'contain',
  },
  {
    id: '3d-robot',
    label: 'Robot',
    section: 'classics3d',
    url: 'https://icons.iconarchive.com/icons/microsoft/fluentui-emoji-3d/256/Robot-3d-icon.png',
    bgColor: 'linear-gradient(135deg, #0D9488 0%, #115E59 100%)',
    fit: 'contain',
  },
  {
    id: '3d-alien',
    label: 'Alien',
    section: 'classics3d',
    url: 'https://icons.iconarchive.com/icons/microsoft/fluentui-emoji-3d/256/Alien-3d-icon.png',
    bgColor: 'linear-gradient(135deg, #22C55E 0%, #166534 100%)',
    fit: 'contain',
  },
  {
    id: '3d-fantasma',
    label: 'Fantasma',
    section: 'classics3d',
    url: 'https://icons.iconarchive.com/icons/microsoft/fluentui-emoji-3d/256/Ghost-3d-icon.png',
    bgColor: 'linear-gradient(135deg, #6366F1 0%, #3730A3 100%)',
    fit: 'contain',
  },
  {
    id: '3d-muneco-nieve',
    label: 'Muñeco de Nieve',
    section: 'classics3d',
    url: 'https://icons.iconarchive.com/icons/microsoft/fluentui-emoji-3d/256/Snowman-3d-icon.png',
    bgColor: 'linear-gradient(135deg, #38BDF8 0%, #0369A1 100%)',
    fit: 'contain',
  },
  {
    id: '3d-ninja',
    label: 'Ninja',
    section: 'classics3d',
    url: 'https://icons.iconarchive.com/icons/microsoft/fluentui-emoji-3d/256/Ninja-3d-Medium-Light-icon.png',
    bgColor: 'linear-gradient(135deg, #374151 0%, #111827 100%)',
    fit: 'contain',
  },
  {
    id: '3d-astronauta',
    label: 'Astronauta',
    section: 'classics3d',
    url: 'https://icons.iconarchive.com/icons/microsoft/fluentui-emoji-3d/256/Astronaut-3d-Default-icon.png',
    bgColor: 'linear-gradient(135deg, #2563EB 0%, #1E3A8A 100%)',
    fit: 'contain',
  },
  {
    id: '3d-mago',
    label: 'Mago',
    section: 'classics3d',
    url: 'https://icons.iconarchive.com/icons/microsoft/fluentui-emoji-3d/256/Person-Mage-3d-Default-icon.png',
    bgColor: 'linear-gradient(135deg, #4338CA 0%, #1E1B4B 100%)',
    fit: 'contain',
  },
  {
    id: '3d-superheroina',
    label: 'Superheroína',
    section: 'classics3d',
    url: 'https://icons.iconarchive.com/icons/microsoft/fluentui-emoji-3d/256/Woman-Superhero-3d-Medium-Light-icon.png',
    bgColor: 'linear-gradient(135deg, #EF4444 0%, #991B1B 100%)',
    fit: 'contain',
  },
  {
    id: '3d-supervillano',
    label: 'Supervillano',
    section: 'classics3d',
    url: 'https://icons.iconarchive.com/icons/microsoft/fluentui-emoji-3d/256/Person-Supervillain-3d-Dark-icon.png',
    bgColor: 'linear-gradient(135deg, #6D28D9 0%, #3B0764 100%)',
    fit: 'contain',
  },
];

// DiceBear CDN: 25+ variaciones dinámicas (bottts, pixel-art, fun-emoji, thumbs, lorelei)
const DICEBEAR_SPECS: Array<{
  style: 'bottts' | 'pixel-art' | 'fun-emoji' | 'thumbs' | 'lorelei';
  labelPrefix: string;
  seeds: Array<{ seed: string; bg: string }>;
}> = [
  {
    style: 'bottts',
    labelPrefix: 'Bot',
    seeds: [
      { seed: 'CinefluxRed', bg: 'e50914' },
      { seed: 'CinefluxBlue', bg: '0071eb' },
      { seed: 'CyberSpark', bg: 'f59e0b' },
      { seed: 'NeonPulse', bg: '8b5cf6' },
      { seed: 'MechaRex', bg: '10b981' },
    ],
  },
  {
    style: 'pixel-art',
    labelPrefix: 'Pixel',
    seeds: [
      { seed: 'PixelHero', bg: 'f39c12' },
      { seed: 'PixelKid', bg: '2ecc71' },
      { seed: 'ArcadePro', bg: '3b82f6' },
      { seed: 'RetroNova', bg: 'ec4899' },
      { seed: 'BitKnight', bg: 'ef4444' },
    ],
  },
  {
    style: 'fun-emoji',
    labelPrefix: 'Emoji',
    seeds: [
      { seed: 'Joy', bg: 'f97316' },
      { seed: 'Sunny', bg: 'eab308' },
      { seed: 'Chill', bg: '06b6d4' },
      { seed: 'Hyper', bg: 'a855f7' },
      { seed: 'Spark', bg: 'e11d48' },
    ],
  },
  {
    style: 'thumbs',
    labelPrefix: 'Pop',
    seeds: [
      { seed: 'Buddy', bg: '22c55e' },
      { seed: 'Cosmo', bg: '2563eb' },
      { seed: 'Blaze', bg: 'dc2626' },
      { seed: 'Echo', bg: '7c3aed' },
      { seed: 'Minty', bg: '14b8a6' },
    ],
  },
  {
    style: 'lorelei',
    labelPrefix: 'Ilustrado',
    seeds: [
      { seed: 'Felix', bg: 'b6e3f4' },
      { seed: 'Dara', bg: 'ffd5dc' },
      { seed: 'Luna', bg: 'c0aede' },
      { seed: 'Kaito', bg: 'd1f4d9' },
      { seed: 'Sora', bg: 'ffdfbf' },
    ],
  },
];

export const DICEBEAR_AVATARS: AvatarOption[] = DICEBEAR_SPECS.flatMap((spec) =>
  spec.seeds.map(({ seed, bg }) => ({
    id: `dicebear-${spec.style}-${seed.toLowerCase()}`,
    label: `${spec.labelPrefix} ${seed}`,
    section: 'classics3d' as const,
    url: `https://api.dicebear.com/7.x/${spec.style}/svg?seed=${encodeURIComponent(seed)}&backgroundColor=${bg}`,
    fit: 'cover-center' as const,
  }))
);

// Pokémon Official Artwork (IDs 1..45 + 94, 133, 143, 149, 150)
const POKEMON_IDS: number[] = [
  ...Array.from({ length: 45 }, (_, i) => i + 1),
  94,
  133,
  143,
  149,
  150,
];

const POKEMON_BG_PALETTE = [
  'linear-gradient(135deg, #16A34A 0%, #14532D 100%)',
  'linear-gradient(135deg, #EA580C 0%, #9A3412 100%)',
  'linear-gradient(135deg, #0284C7 0%, #1E3A8A 100%)',
  'linear-gradient(135deg, #FACC15 0%, #CA8A04 100%)',
  'linear-gradient(135deg, #7C3AED 0%, #4C1D95 100%)',
  'linear-gradient(135deg, #E50914 0%, #881337 100%)',
  'linear-gradient(135deg, #0D9488 0%, #134E4A 100%)',
  'linear-gradient(135deg, #DB2777 0%, #831843 100%)',
];

const POKEMON_SPECIAL_NAMES: Record<number, string> = {
  1: 'Bulbasaur',
  4: 'Charmander',
  6: 'Charizard',
  7: 'Squirtle',
  9: 'Blastoise',
  25: 'Pikachu',
  39: 'Jigglypuff',
  94: 'Gengar',
  133: 'Eevee',
  143: 'Snorlax',
  149: 'Dragonite',
  150: 'Mewtwo',
};

export const POKEMON_AVATARS: AvatarOption[] = POKEMON_IDS.map((id, idx) => ({
  id: `poke-${id}`,
  label: POKEMON_SPECIAL_NAMES[id] ?? `Pokémon #${id}`,
  section: 'pokemon' as const,
  url: `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${id}.png`,
  bgColor:
    id === 25
      ? 'linear-gradient(135deg, #FACC15 0%, #D97706 100%)'
      : POKEMON_BG_PALETTE[idx % POKEMON_BG_PALETTE.length],
  fit: 'contain' as const,
}));

export const CURATED_ANIME_AVATARS: AvatarOption[] = [
  {
    id: 'anime-edward',
    label: 'Edward Elric',
    section: 'anime',
    url: 'https://s4.anilist.co/file/anilistcdn/character/large/b16-80wd87nl1Rue.png',
    fit: 'cover-top',
  },
  {
    id: 'anime-rukia',
    label: 'Rukia Kuchiki',
    section: 'anime',
    url: 'https://s4.anilist.co/file/anilistcdn/character/large/b6-25WoBeWMZXBc.png',
    fit: 'cover-top',
  },
  {
    id: 'anime-faye',
    label: 'Faye Valentine',
    section: 'anime',
    url: 'https://s4.anilist.co/file/anilistcdn/character/large/b2-0Iszg6Izgt4p.png',
    fit: 'cover-top',
  },
  {
    id: 'anime-haruhi',
    label: 'Haruhi Suzumiya',
    section: 'anime',
    url: 'https://s4.anilist.co/file/anilistcdn/character/large/b18-SAz5kAo2Fhm1.png',
    fit: 'cover-top',
  },
  {
    id: 'anime-megumin',
    label: 'Megumin',
    section: 'anime',
    url: 'https://s4.anilist.co/file/anilistcdn/character/large/b89361-xH1t0q5WeAN8.png',
    fit: 'cover-top',
  },
  {
    id: 'anime-zerotwo',
    label: 'Zero Two',
    section: 'anime',
    url: 'https://s4.anilist.co/file/anilistcdn/character/large/b124381-pkTKi6HHNuVR.png',
    fit: 'cover-top',
  },
  {
    id: 'anime-mai',
    label: 'Mai Sakurajima',
    section: 'anime',
    url: 'https://s4.anilist.co/file/anilistcdn/character/large/b127222-IY5iDRuXLY8i.png',
    fit: 'cover-top',
  },
];

export const AVATAR_GALLERY: AvatarOption[] = [
  ...CLASSIC_SMILEY_AVATARS,
  ...ANIMALS_3D_AVATARS,
  ...DICEBEAR_AVATARS,
  ...POKEMON_AVATARS,
  ...CURATED_ANIME_AVATARS,
];

export const DEFAULT_PROFILES: Profile[] = [
  {
    id: 'profile-alex',
    name: 'Alex',
    avatarUrl: ANIMALS_3D_AVATARS[2].url, // Perro
    avatarBg: ANIMALS_3D_AVATARS[2].bgColor,
    language: 'Español',
    isKids: false,
    favoriteGenres: [28, 878, 53],
    autoplayNext: true,
    autoplayPreviews: true,
  },
  {
    id: 'profile-sofia',
    name: 'Sofía',
    avatarUrl: ANIMALS_3D_AVATARS[0].url, // Gato Naranja
    avatarBg: ANIMALS_3D_AVATARS[0].bgColor,
    language: 'Español',
    isKids: false,
    favoriteGenres: [18, 10749, 35],
    autoplayNext: true,
    autoplayPreviews: true,
  },
  {
    id: 'profile-mateo',
    name: 'Mateo',
    avatarUrl: ANIMALS_3D_AVATARS[20].url, // Ninja
    avatarBg: ANIMALS_3D_AVATARS[20].bgColor,
    language: 'Español',
    isKids: false,
    favoriteGenres: [16, 14, 12],
    autoplayNext: true,
    autoplayPreviews: false,
  },
  {
    id: 'profile-ninos',
    name: 'Niños',
    avatarUrl: ANIMALS_3D_AVATARS[4].url, // Panda
    avatarBg: ANIMALS_3D_AVATARS[4].bgColor,
    language: 'Español',
    isKids: true,
    favoriteGenres: [16, 10751],
    autoplayNext: true,
    autoplayPreviews: true,
  },
];

export const MAX_PROFILES = 5;
