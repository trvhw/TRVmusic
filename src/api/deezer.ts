import type {
  AlbumDetails,
  AlbumSummary,
  ArtistSummary,
  CategoryRegion,
  MusicCategory,
  Track,
} from '../types';

const DEEZER_API = 'https://api.deezer.com';
const REQUEST_TIMEOUT_MS = 12000;

interface DeezerAlbum {
  id?: number;
  title?: string;
  cover_xl?: string;
  cover_big?: string;
  cover_medium?: string;
}

interface DeezerArtist {
  id?: number;
  name?: string;
}

interface DeezerTrack {
  id?: number;
  title?: string;
  duration?: number;
  preview?: string;
  explicit_lyrics?: boolean;
  artist?: DeezerArtist;
  album?: DeezerAlbum;
}

interface DeezerArtistResult {
  id?: number;
  name?: string;
  picture_xl?: string;
  picture_big?: string;
  picture_medium?: string;
  nb_album?: number;
  nb_fan?: number;
}

interface DeezerAlbumResult extends DeezerAlbum {
  release_date?: string;
  record_type?: string;
  nb_tracks?: number;
  fans?: number;
  explicit_lyrics?: boolean;
  artist?: DeezerArtist;
  tracks?: { data?: DeezerTrack[] };
  tracklist?: string;
}

interface DeezerPage<T> {
  data?: T[];
  next?: string;
  error?: { message?: string; type?: string };
}

interface DeezerListResponse {
  data?: DeezerTrack[];
  error?: { message?: string; type?: string };
}

interface DeezerChartResponse extends DeezerListResponse {
  tracks?: { data?: DeezerTrack[] };
}

interface DeezerPlaylist {
  id?: number;
  title?: string;
  nb_tracks?: number;
  nb_fans?: number;
}

function mapTrack(raw: DeezerTrack): Track | null {
  if (!raw.id || !raw.title) {
    return null;
  }

  return {
    id: String(raw.id),
    title: raw.title,
    artist: raw.artist?.name ?? 'Artista desconocido',
    album: raw.album?.title ?? '',
    duration: raw.duration ?? 0,
    artwork:
      raw.album?.cover_xl ??
      raw.album?.cover_big ??
      raw.album?.cover_medium ??
      '',
    explicit: raw.explicit_lyrics === true,
  };
}

function mapTracks(raw: DeezerTrack[] | undefined): Track[] {
  if (!raw) {
    return [];
  }

  return raw
    .map(mapTrack)
    .filter((track): track is Track => track !== null)
    .reduce(preferExplicitCopy, [] as Track[]);
}

/** "Sweet Dreams (Remastered)" and "Sweet Dreams" count as the same song. */
function canonicalTrackTitle(title: string): string {
  return title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(
      /\((?:[^)]*\b(?:remaster(?:ed)?|radio edit|deluxe|explicit|clean|censored|edited|mono|stereo|bonus|album version|single version|explicit lyrics)\b[^)]*)\)/gi,
      ' '
    )
    .replace(
      /\[(?:[^\]]*\b(?:remaster(?:ed)?|radio edit|deluxe|explicit|clean|censored|edited|mono|stereo)\b[^\]]*)\]/gi,
      ' '
    )
    .replace(/\s+-\s+.*\b(?:remaster(?:ed)?|clean(?:\s+version)?|censored|radio edit|edited)\b.*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function canonicalArtist(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function trackDuplicateKey(track: Track): string {
  return `${canonicalTrackTitle(track.title) || track.id}|${canonicalArtist(track.artist)}`;
}

/**
 * Same song and artist: keep the explicit album version and drop Clean /
 * Radio Edit copies. The first occurrence stays in place so popularity order
 * does not change.
 */
function preferExplicitCopy(tracks: Track[], track: Track): Track[] {
  const key = trackDuplicateKey(track);
  const index = tracks.findIndex((item) => trackDuplicateKey(item) === key);

  if (index < 0) {
    tracks.push(track);
    return tracks;
  }

  if (track.explicit && !tracks[index].explicit) {
    tracks[index] = track;
  }

  return tracks;
}

/** Keep the first (most popular) copy of each title, preferring explicit. */
function dedupeTracksByTitle(tracks: Track[]): Track[] {
  return tracks.reduce(preferExplicitCopy, [] as Track[]);
}

function apiUrl(path: string): string {
  if (path.startsWith('http://') || path.startsWith('https://')) {
    return path;
  }

  return `${DEEZER_API}${path}`;
}

/** Deezer pages link to the next chunk with an absolute URL. */
function nextPath(next: string | undefined): string | null {
  if (!next) {
    return null;
  }

  if (next.startsWith(DEEZER_API)) {
    return next.slice(DEEZER_API.length);
  }

  return next;
}

async function request<T>(path: string): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(apiUrl(path), {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(`Deezer respondió con HTTP ${response.status}`);
    }

    const json = (await response.json()) as T & {
      error?: { message?: string };
    };

    if (json.error) {
      throw new Error(json.error.message ?? 'Error de la API de Deezer');
    }

    return json;
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error('Deezer tardó demasiado en responder. Revisa tu conexión.');
    }

    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

export async function searchTracks(query: string): Promise<Track[]> {
  const term = query.trim();

  if (!term) {
    return [];
  }

  const data = await request<DeezerListResponse>(
    `/search?q=${encodeURIComponent(term)}&limit=40`
  );

  return mapTracks(data.data);
}

function mapArtist(raw: DeezerArtistResult): ArtistSummary | null {
  if (!raw.id || !raw.name) {
    return null;
  }

  return {
    id: String(raw.id),
    name: raw.name,
    picture: raw.picture_xl ?? raw.picture_big ?? raw.picture_medium ?? '',
    albumCount: raw.nb_album ?? 0,
    fanCount: raw.nb_fan ?? 0,
  };
}

function coverOf(raw: DeezerAlbum | undefined): string {
  return raw?.cover_xl ?? raw?.cover_big ?? raw?.cover_medium ?? '';
}

function mapAlbum(raw: DeezerAlbumResult): AlbumSummary | null {
  if (!raw.id || !raw.title) {
    return null;
  }

  return {
    id: String(raw.id),
    title: raw.title,
    cover: coverOf(raw),
    releaseDate: raw.release_date ?? '',
    recordType: raw.record_type ?? 'album',
    trackCount: raw.nb_tracks ?? 0,
    fanCount: raw.fans ?? 0,
    explicit: raw.explicit_lyrics === true,
  };
}

/** "Antichrist Superstar (Deluxe Edition)" and the plain title collapse together. */
function normalizeAlbumTitle(title: string): string {
  return title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(
      /\b(deluxe|remaster(?:ed)?|explicit|expanded|anniversary|edition|version|bonus|tracks?)\b/g,
      ' '
    )
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function albumLooksCensored(title: string): boolean {
  return /\b(clean|censored|edited|radio edit)\b/i.test(title);
}

function albumPreference(album: AlbumSummary): number {
  const explicitBoost = album.explicit ? 1_000_000_000 : 0;
  const censoredPenalty = albumLooksCensored(album.title) ? 500_000_000 : 0;

  return (
    explicitBoost -
    censoredPenalty +
    (album.trackCount ?? 0) * 1_000_000 +
    (album.fanCount ?? 0)
  );
}

/**
 * Same normalized title and same kind of release: keep the edition with more
 * tracks, or the one more people have (the available catalog edition).
 */
function dedupeAlbums(albums: AlbumSummary[]): AlbumSummary[] {
  const kept = new Map<string, AlbumSummary>();

  for (const album of albums) {
    const key = `${album.recordType}:${normalizeAlbumTitle(album.title) || album.id}`;
    const current = kept.get(key);

    if (!current || albumPreference(album) > albumPreference(current)) {
      kept.set(key, album);
    }
  }

  return [...kept.values()];
}

function mapAlbumTrack(
  raw: DeezerTrack,
  albumTitle: string,
  artwork: string,
  fallbackArtist: string
): Track | null {
  if (!raw.id || !raw.title) {
    return null;
  }

  return {
    id: String(raw.id),
    title: raw.title,
    artist: raw.artist?.name ?? fallbackArtist,
    album: albumTitle,
    duration: raw.duration ?? 0,
    artwork,
    explicit: raw.explicit_lyrics === true,
  };
}

async function collectPages<T>(
  path: string,
  limit: number
): Promise<T[]> {
  const items: T[] = [];
  let cursor: string | null = path;

  while (cursor && items.length < limit) {
    const page: DeezerPage<T> = await request<DeezerPage<T>>(cursor);
    items.push(...(page.data ?? []));
    cursor = nextPath(page.next);
  }

  return items.slice(0, limit);
}

export async function searchArtists(query: string): Promise<ArtistSummary[]> {
  const term = query.trim();

  if (!term) {
    return [];
  }

  const data = await request<DeezerPage<DeezerArtistResult>>(
    `/search/artist?q=${encodeURIComponent(term)}&limit=8`
  );

  return (data.data ?? [])
    .map(mapArtist)
    .filter((artist): artist is ArtistSummary => artist !== null);
}

export async function getArtistAlbums(artistId: string): Promise<AlbumSummary[]> {
  // Deezer defaults to 25. Follow `next` until the catalog is exhausted so
  // older studio albums are not dropped after the first page.
  const raw = await collectPages<DeezerAlbumResult>(
    `/artist/${encodeURIComponent(artistId)}/albums?limit=100`,
    2000
  );

  const albums: AlbumSummary[] = [];

  for (const item of raw) {
    const album = mapAlbum(item);

    if (album) {
      albums.push(album);
    }
  }

  return dedupeAlbums(albums);
}

export async function getArtistTopTracks(
  artistId: string,
  limit = 30
): Promise<Track[]> {
  const data = await request<DeezerListResponse>(
    `/artist/${encodeURIComponent(artistId)}/top?limit=50`
  );
  const popular = dedupeTracksByTitle(mapTracks(data.data));
  const cap = limit > 0 ? limit : 30;

  return popular.slice(0, cap);
}

async function searchPlaylists(
  query: string,
  limit: number
): Promise<DeezerPlaylist[]> {
  const term = query.trim();

  if (!term) {
    return [];
  }

  const data = await request<DeezerPage<DeezerPlaylist>>(
    `/search/playlist?q=${encodeURIComponent(term)}&limit=${limit}`
  );

  return data.data ?? [];
}

async function tracksFromPlaylist(playlistId: number): Promise<Track[]> {
  const data = await request<DeezerListResponse>(
    `/playlist/${playlistId}/tracks?limit=40`
  );

  return mapTracks(data.data);
}

function rankPlaylists(
  playlists: DeezerPlaylist[],
  minTracks: number
): DeezerPlaylist[] {
  return playlists
    .filter((playlist) => playlist.id != null && (playlist.nb_tracks ?? 0) >= minTracks)
    .sort((left, right) => (right.nb_fans ?? 0) - (left.nb_fans ?? 0));
}

async function tracksFromBestPlaylist(
  query: string,
  searchLimit: number,
  minTracks: number
): Promise<Track[]> {
  const ranked = rankPlaylists(await searchPlaylists(query, searchLimit), minTracks);

  for (const playlist of ranked) {
    if (playlist.id == null) {
      continue;
    }

    const tracks = await tracksFromPlaylist(playlist.id);

    if (tracks.length > 0) {
      return tracks;
    }
  }

  return [];
}

async function searchTracksByQuery(query: string): Promise<Track[]> {
  const term = query.trim();

  if (!term) {
    return [];
  }

  const search = await request<DeezerListResponse>(
    `/search?q=${encodeURIComponent(term)}&limit=40`
  );

  return mapTracks(search.data);
}

export async function getTracksByCategory(
  category: Pick<MusicCategory, 'genreId' | 'internationalQuery' | 'spainQuery'>,
  region: CategoryRegion = 'international'
): Promise<Track[]> {
  if (region === 'spain') {
    const fromPlaylist = await tracksFromBestPlaylist(category.spainQuery, 10, 10);

    if (fromPlaylist.length > 0) {
      return fromPlaylist;
    }

    return searchTracksByQuery(category.spainQuery);
  }

  if (category.genreId != null) {
    const chart = await request<DeezerChartResponse>(
      `/chart/${category.genreId}/tracks?limit=40`
    );
    const chartTracks = mapTracks(chart.data ?? chart.tracks?.data);

    if (chartTracks.length > 0) {
      return chartTracks;
    }
  }

  const fromPlaylist = await tracksFromBestPlaylist(
    category.internationalQuery,
    5,
    1
  );

  if (fromPlaylist.length > 0) {
    return fromPlaylist;
  }

  return searchTracksByQuery(category.internationalQuery);
}

export async function getAlbum(albumId: string): Promise<AlbumDetails> {
  const info = await request<DeezerAlbumResult>(
    `/album/${encodeURIComponent(albumId)}`
  );

  const summary = mapAlbum(info);

  if (!summary) {
    throw new Error('Deezer no devolvió los datos del álbum');
  }

  const artist = info.artist?.name ?? 'Artista desconocido';
  const rawTracks = await collectPages<DeezerTrack>(
    `/album/${encodeURIComponent(albumId)}/tracks?limit=100`,
    200
  );

  const tracks = rawTracks
    .map((track) => mapAlbumTrack(track, summary.title, summary.cover, artist))
    .filter((track): track is Track => track !== null)
    .reduce(preferExplicitCopy, [] as Track[]);

  return {
    ...summary,
    artist,
    tracks,
  };
}

export async function getTrendingTracks(): Promise<Track[]> {
  const data = await request<DeezerChartResponse>('/chart/0/tracks?limit=50');

  return mapTracks(data.data ?? data.tracks?.data);
}
