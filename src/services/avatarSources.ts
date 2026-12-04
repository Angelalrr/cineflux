import {
  ANIMALS_3D_AVATARS,
  CLASSIC_SMILEY_AVATARS,
  CURATED_ANIME_AVATARS,
  DICEBEAR_AVATARS,
  POKEMON_AVATARS,
  type AvatarOption,
  type AvatarSection,
} from '../types/profile';

const JIKAN_PAGE_1 = 'https://api.jikan.moe/v4/top/characters?page=1&limit=25';
const JIKAN_PAGE_2 = 'https://api.jikan.moe/v4/top/characters?page=2&limit=25';
const ANILIST_GRAPHQL = 'https://graphql.anilist.co';
const DRAGONBALL_API = 'https://dragonball-api.com/api/characters?limit=58';
const SUPERHERO_ALL_URL =
  'https://cdn.jsdelivr.net/gh/akabab/superhero-api@0.3.0/api/all.json';
const AMIIBO_PRIMARY_API = 'https://amiiboapi.org/api/amiibo/';
const AMIIBO_FALLBACK_API = 'https://www.amiiboapi.com/api/amiibo';
const DISNEY_API = 'https://api.disneyapi.dev/character?pageSize=60';
const RICK_MORTY_PAGE_1 = 'https://rickandmortyapi.com/api/character?page=1';
const RICK_MORTY_PAGE_2 = 'https://rickandmortyapi.com/api/character?page=2';
const FUTURAMA_API = 'https://api.sampleapis.com/futurama/characters';
const AVATAR_AANG_API = 'https://api.sampleapis.com/avatar/characters';
const HARRY_POTTER_API = 'https://hp-api.onrender.com/api/characters';

const VIBRANT_GRADIENTS = [
  'linear-gradient(135deg, #E50914 0%, #881337 100%)',
  'linear-gradient(135deg, #0071EB 0%, #1E3A8A 100%)',
  'linear-gradient(135deg, #16A34A 0%, #14532D 100%)',
  'linear-gradient(135deg, #EA580C 0%, #9A3412 100%)',
  'linear-gradient(135deg, #7C3AED 0%, #4C1D95 100%)',
  'linear-gradient(135deg, #D97706 0%, #78350F 100%)',
  'linear-gradient(135deg, #0D9488 0%, #115E59 100%)',
  'linear-gradient(135deg, #DB2777 0%, #831843 100%)',
];

const DRAGONBALL_GRADIENTS = [
  'linear-gradient(135deg, #EA580C 0%, #9A3412 100%)',
  'linear-gradient(135deg, #1D4ED8 0%, #1E3A8A 100%)',
  'linear-gradient(135deg, #7C3AED 0%, #4C1D95 100%)',
  'linear-gradient(135deg, #D97706 0%, #78350F 100%)',
  'linear-gradient(135deg, #DC2626 0%, #7F1D1D 100%)',
];

let cachedAllSections: AvatarSection[] | null = null;
let allSectionsInFlight: Promise<AvatarSection[]> | null = null;

async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = 4500
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export function dedupeAvatarOptions(list: AvatarOption[]): AvatarOption[] {
  const seen = new Set<string>();
  const out: AvatarOption[] = [];
  for (const item of list) {
    if (!item.url || seen.has(item.url)) continue;
    seen.add(item.url);
    out.push(item);
  }
  return out;
}

export function dedupeByCharacterName<
  T extends { character?: string; image?: string },
>(items: T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of items) {
    const key = (item.character ?? '').trim().toLowerCase();
    if (!key || !item.image || seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

export function getInstantAvatarSections(): AvatarSection[] {
  return [
    {
      id: 'classics3d',
      title: 'Los Clásicos y Dibujitos 3D',
      items: dedupeAvatarOptions([
        ...CLASSIC_SMILEY_AVATARS,
        ...ANIMALS_3D_AVATARS,
        ...DICEBEAR_AVATARS,
      ]),
    },
    {
      id: 'pokemon',
      title: 'Pokémon',
      items: POKEMON_AVATARS,
    },
  ];
}

interface JikanCharacter {
  mal_id: number;
  name: string;
  images?: { jpg?: { image_url?: string } };
}

interface AniListCharacter {
  id: number;
  name?: { full?: string };
  image?: { large?: string };
}

async function fetchAnimeSection(): Promise<AvatarOption[]> {
  const jikanFetch = async (url: string): Promise<AvatarOption[]> => {
    const res = await fetchWithTimeout(url, {}, 3000);
    if (!res.ok) throw new Error(`Jikan ${res.status}`);
    const payload = (await res.json()) as { data?: JikanCharacter[] };
    return (payload.data ?? [])
      .filter((c) => Boolean(c.images?.jpg?.image_url))
      .map((c) => ({
        id: `jikan-${c.mal_id}`,
        label: c.name,
        section: 'anime' as const,
        url: c.images!.jpg!.image_url!,
        fit: 'cover-top' as const,
      }));
  };

  const anilistFetch = async (page: number): Promise<AvatarOption[]> => {
    const res = await fetchWithTimeout(
      ANILIST_GRAPHQL,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          query: `query ($page: Int) {
            Page(page: $page, perPage: 25) {
              characters(sort: FAVOURITES_DESC) {
                id
                name { full }
                image { large }
              }
            }
          }`,
          variables: { page },
        }),
      },
      4000
    );
    if (!res.ok) throw new Error(`AniList ${res.status}`);
    const payload = (await res.json()) as {
      data?: { Page?: { characters?: AniListCharacter[] } };
    };
    return (payload.data?.Page?.characters ?? [])
      .filter(
        (c) =>
          Boolean(c.image?.large) &&
          !c.image!.large!.includes('/default.jpg')
      )
      .map((c) => ({
        id: `anilist-${c.id}`,
        label: c.name?.full || 'Personaje Anime',
        section: 'anime' as const,
        url: c.image!.large!,
        fit: 'cover-top' as const,
      }));
  };

  const [j1, j2, a1, a2] = await Promise.allSettled([
    jikanFetch(JIKAN_PAGE_1),
    jikanFetch(JIKAN_PAGE_2),
    anilistFetch(1),
    anilistFetch(2),
  ]);

  return dedupeAvatarOptions([
    ...CURATED_ANIME_AVATARS,
    ...(j1.status === 'fulfilled' ? j1.value : []),
    ...(j2.status === 'fulfilled' ? j2.value : []),
    ...(a1.status === 'fulfilled' ? a1.value : []),
    ...(a2.status === 'fulfilled' ? a2.value : []),
  ]);
}

interface DragonBallCharacter {
  id: number;
  name: string;
  image?: string;
}

async function fetchDragonBallSection(): Promise<AvatarOption[]> {
  const res = await fetchWithTimeout(DRAGONBALL_API, {}, 5000);
  if (!res.ok) throw new Error(`DragonBall ${res.status}`);
  const payload = (await res.json()) as { items?: DragonBallCharacter[] };
  return dedupeAvatarOptions(
    (payload.items ?? [])
      .filter((c) => Boolean(c.image))
      .map((c, idx) => ({
        id: `db-${c.id}`,
        label: c.name,
        section: 'dragonball' as const,
        url: c.image!,
        bgColor: DRAGONBALL_GRADIENTS[idx % DRAGONBALL_GRADIENTS.length],
        fit: 'cover-top' as const,
      }))
  );
}

interface SuperheroRecord {
  id: number;
  name: string;
  images?: { md?: string; lg?: string };
}

async function fetchSuperheroesSection(): Promise<AvatarOption[]> {
  const res = await fetchWithTimeout(SUPERHERO_ALL_URL, {}, 5000);
  if (!res.ok) throw new Error(`Superhero ${res.status}`);
  const list = (await res.json()) as SuperheroRecord[];
  return dedupeAvatarOptions(
    list
      .filter((h) => Boolean(h.images?.md))
      .slice(0, 75)
      .map((h) => ({
        id: `hero-${h.id}`,
        label: h.name,
        section: 'superheroes' as const,
        url: h.images!.md!,
        fit: 'cover-top' as const,
      }))
  );
}

interface AmiiboRecord {
  head?: string;
  tail?: string;
  character?: string;
  name?: string;
  image?: string;
}

async function fetchGamingAmiiboSection(): Promise<AvatarOption[]> {
  let res = await fetchWithTimeout(AMIIBO_PRIMARY_API, {}, 5000).catch(
    () => null
  );
  if (!res || !res.ok) {
    res = await fetchWithTimeout(AMIIBO_FALLBACK_API, {}, 4000);
  }
  if (!res.ok) throw new Error(`Amiibo ${res.status}`);
  const payload = (await res.json()) as { amiibo?: AmiiboRecord[] };
  const unique = dedupeByCharacterName(payload.amiibo ?? []).slice(0, 48);
  return dedupeAvatarOptions(
    unique.map((item, idx) => ({
      id: `amiibo-${item.head ?? idx}-${item.tail ?? idx}`,
      label: item.character || item.name || 'Nintendo',
      section: 'gaming' as const,
      url: item.image!,
      bgColor: VIBRANT_GRADIENTS[idx % VIBRANT_GRADIENTS.length],
      fit: 'contain' as const,
    }))
  );
}

interface DisneyCharacter {
  _id: number;
  name: string;
  imageUrl?: string;
}

async function fetchDisneySection(): Promise<AvatarOption[]> {
  const res = await fetchWithTimeout(DISNEY_API, {}, 5000);
  if (!res.ok) throw new Error(`Disney ${res.status}`);
  const payload = (await res.json()) as {
    data?: DisneyCharacter[] | DisneyCharacter;
  };
  const list = Array.isArray(payload.data)
    ? payload.data
    : payload.data
      ? [payload.data]
      : [];

  return dedupeAvatarOptions(
    list
      .filter(
        (d) =>
          typeof d.imageUrl === 'string' &&
          d.imageUrl.startsWith('http') &&
          !d.imageUrl.toLowerCase().includes('placeholder')
      )
      .map((d) => ({
        id: `disney-${d._id}`,
        label: d.name,
        section: 'disney' as const,
        url: d.imageUrl!,
        fit: 'cover-top' as const,
      }))
  );
}

interface RickMortyCharacter {
  id: number;
  name: string;
  image?: string;
}

async function fetchRickMortySection(): Promise<AvatarOption[]> {
  const fetchPage = async (url: string): Promise<AvatarOption[]> => {
    const res = await fetchWithTimeout(url, {}, 4500);
    if (!res.ok) throw new Error(`RM ${res.status}`);
    const payload = (await res.json()) as { results?: RickMortyCharacter[] };
    return (payload.results ?? [])
      .filter((c) => Boolean(c.image))
      .map((c) => ({
        id: `rm-${c.id}`,
        label: c.name,
        section: 'rickmorty' as const,
        url: c.image!,
        fit: 'cover-top' as const,
      }));
  };

  const [p1, p2] = await Promise.allSettled([
    fetchPage(RICK_MORTY_PAGE_1),
    fetchPage(RICK_MORTY_PAGE_2),
  ]);

  return dedupeAvatarOptions([
    ...(p1.status === 'fulfilled' ? p1.value : []),
    ...(p2.status === 'fulfilled' ? p2.value : []),
  ]);
}

interface FuturamaCharacter {
  name?: { first?: string; middle?: string; last?: string };
  images?: { main?: string };
}

interface AvatarAangCharacter {
  id: number;
  name: string;
  image?: string;
}

async function fetchFuturamaAndAangSection(): Promise<AvatarOption[]> {
  const fetchFuturama = async (): Promise<AvatarOption[]> => {
    const res = await fetchWithTimeout(FUTURAMA_API, {}, 4500);
    if (!res.ok) throw new Error(`Futurama ${res.status}`);
    const list = (await res.json()) as FuturamaCharacter[];
    return list
      .filter((c) => Boolean(c.images?.main))
      .map((c, idx) => {
        const fullName = [c.name?.first, c.name?.middle, c.name?.last]
          .filter(Boolean)
          .join(' ')
          .trim();
        return {
          id: `futurama-${idx}`,
          label: fullName || `Futurama #${idx + 1}`,
          section: 'futurama_aang' as const,
          url: c.images!.main!,
          bgColor: VIBRANT_GRADIENTS[idx % VIBRANT_GRADIENTS.length],
          fit: 'contain' as const,
        };
      });
  };

  const fetchAang = async (): Promise<AvatarOption[]> => {
    const res = await fetchWithTimeout(AVATAR_AANG_API, {}, 4500);
    if (!res.ok) throw new Error(`Aang ${res.status}`);
    const list = (await res.json()) as AvatarAangCharacter[];
    return list
      .filter((c) => Boolean(c.image))
      .map((c) => ({
        id: `aang-${c.id}`,
        label: c.name,
        section: 'futurama_aang' as const,
        url: c.image!,
        fit: 'cover-top' as const,
      }));
  };

  const [fut, aang] = await Promise.allSettled([
    fetchFuturama(),
    fetchAang(),
  ]);

  return dedupeAvatarOptions([
    ...(aang.status === 'fulfilled' ? aang.value : []),
    ...(fut.status === 'fulfilled' ? fut.value : []),
  ]);
}

interface HarryPotterCharacter {
  id?: string;
  name: string;
  image?: string;
}

async function fetchHarryPotterSection(): Promise<AvatarOption[]> {
  const res = await fetchWithTimeout(HARRY_POTTER_API, {}, 4000);
  if (!res.ok) throw new Error(`HP ${res.status}`);
  const list = (await res.json()) as HarryPotterCharacter[];
  return dedupeAvatarOptions(
    list
      .filter((c) => typeof c.image === 'string' && c.image.trim().length > 0)
      .map((c, idx) => ({
        id: `hp-${c.id ?? idx}`,
        label: c.name,
        section: 'harrypotter' as const,
        url: c.image!,
        fit: 'cover-top' as const,
      }))
  );
}

export async function fetchAllAvatarSections(): Promise<AvatarSection[]> {
  if (cachedAllSections) return cachedAllSections;
  if (allSectionsInFlight) return allSectionsInFlight;

  allSectionsInFlight = (async () => {
    const instant = getInstantAvatarSections();
    const classics3d = instant[0];
    const pokemon = instant[1];

    const [
      animeRes,
      dragonBallRes,
      superheroRes,
      gamingRes,
      disneyRes,
      rickMortyRes,
      futuramaAangRes,
      hpRes,
    ] = await Promise.allSettled([
      fetchAnimeSection(),
      fetchDragonBallSection(),
      fetchSuperheroesSection(),
      fetchGamingAmiiboSection(),
      fetchDisneySection(),
      fetchRickMortySection(),
      fetchFuturamaAndAangSection(),
      fetchHarryPotterSection(),
    ]);

    const animeItems =
      animeRes.status === 'fulfilled' && animeRes.value.length > 0
        ? animeRes.value
        : CURATED_ANIME_AVATARS;

    const allSections: AvatarSection[] = [
      classics3d,
      {
        id: 'anime',
        title: 'Personajes de Anime',
        items: animeItems,
      },
      {
        id: 'dragonball',
        title: 'Dragon Ball',
        items:
          dragonBallRes.status === 'fulfilled' ? dragonBallRes.value : [],
      },
      {
        id: 'superheroes',
        title: 'Superhéroes, Star Wars, Cómics y Cine',
        items:
          superheroRes.status === 'fulfilled' ? superheroRes.value : [],
      },
      {
        id: 'gaming',
        title: 'Videojuegos Nintendo, Mario, Zelda y Sonic',
        items: gamingRes.status === 'fulfilled' ? gamingRes.value : [],
      },
      pokemon,
      {
        id: 'disney',
        title: 'Disney y Pixar',
        items: disneyRes.status === 'fulfilled' ? disneyRes.value : [],
      },
      {
        id: 'rickmorty',
        title: 'Rick & Morty',
        items:
          rickMortyRes.status === 'fulfilled' ? rickMortyRes.value : [],
      },
      {
        id: 'futurama_aang',
        title: 'Futurama y Avatar: La Leyenda de Aang',
        items:
          futuramaAangRes.status === 'fulfilled' ? futuramaAangRes.value : [],
      },
      {
        id: 'harrypotter',
        title: 'Harry Potter',
        items: hpRes.status === 'fulfilled' ? hpRes.value : [],
      },
    ];

    const populated = allSections.filter((s) => s.items.length > 0);
    cachedAllSections = populated;
    return populated;
  })().finally(() => {
    allSectionsInFlight = null;
  });

  return allSectionsInFlight;
}
