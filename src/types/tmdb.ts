export type MediaType = 'movie' | 'tv';

export interface MediaItem {
  id: number;
  media_type?: MediaType | 'person';
  title?: string;
  name?: string;
  original_title?: string;
  original_name?: string;
  overview: string;
  backdrop_path: string | null;
  poster_path: string | null;
  vote_average: number;
  vote_count?: number;
  popularity?: number;
  release_date?: string;
  first_air_date?: string;
  genre_ids?: number[];
  adult?: boolean;
  original_language?: string;
}

export interface Genre {
  id: number;
  name: string;
}

export interface VideoResult {
  id: string;
  iso_639_1: string;
  iso_3166_1: string;
  key: string;
  name: string;
  site: string;
  size: number;
  type: 'Trailer' | 'Teaser' | 'Clip' | 'Featurette' | 'Behind the Scenes' | string;
  official: boolean;
  published_at?: string;
}

export interface CastMember {
  id: number;
  name: string;
  original_name?: string;
  character: string;
  profile_path: string | null;
  order: number;
}

export interface SeasonSummary {
  id: number;
  season_number: number;
  name: string;
  episode_count: number;
  poster_path: string | null;
  air_date?: string;
}

export interface EpisodeItem {
  id: number;
  episode_number: number;
  season_number: number;
  name: string;
  overview: string;
  still_path: string | null;
  runtime?: number | null;
  air_date?: string;
}

export interface SeasonDetailsResponse {
  id: number;
  season_number: number;
  name: string;
  overview?: string;
  episodes: EpisodeItem[];
}

export interface ExternalIdsResponse {
  id: number;
  imdb_id: string | null;
}

export interface MediaDetails extends MediaItem {
  genres: Genre[];
  runtime?: number;
  episode_run_time?: number[];
  number_of_seasons?: number;
  number_of_episodes?: number;
  seasons?: SeasonSummary[];
  external_ids?: ExternalIdsResponse;
  tagline?: string;
  status?: string;
  spoken_languages?: Array<{ english_name: string; iso_639_1: string; name: string }>;
  production_countries?: Array<{ iso_3166_1: string; name: string }>;
  credits?: {
    cast: CastMember[];
  };
  videos?: {
    results: VideoResult[];
  };
}

export interface PlaybackTarget {
  item: MediaItem;
  mediaType: 'movie' | 'series';
  season?: number;
  episode?: number;
  subtitle?: string;
}

export type NavSection =
  | 'inicio'
  | 'series'
  | 'peliculas'
  | 'novedades'
  | 'mi-lista';

export type RowVariant = 'landscape' | 'continue' | 'top10' | 'netflix-original';
