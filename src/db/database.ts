import { openDatabaseSync, type SQLiteDatabase } from 'expo-sqlite';

import type { DownloadEntry, Playlist, Track } from '../types';

const DATABASE_NAME = 'trvmusic.db';

let database: SQLiteDatabase | null = null;

interface FavoriteRow {
  id: string;
  title: string;
  artist: string;
  album: string;
  duration: number;
  artwork: string;
  explicit: number | null;
  youtube_url: string | null;
  created_at: number;
}

interface DownloadRow extends FavoriteRow {
  local_uri: string;
  extension: string;
  file_size: number;
  loudness_db: number | null;
}

interface PlaylistRow {
  id: string;
  name: string;
  created_at: number;
  updated_at: number;
  track_count: number;
}

interface PlaylistTrackRow extends FavoriteRow {
  playlist_id: string;
  track_id: string;
  position: number;
}

function rowToTrack(row: FavoriteRow): Track {
  return {
    id: row.id,
    title: row.title,
    artist: row.artist,
    album: row.album,
    duration: row.duration,
    artwork: row.artwork,
    explicit: row.explicit === 1,
    youtubeUrl: row.youtube_url || undefined,
  };
}

function rowToDownload(row: DownloadRow): DownloadEntry {
  return {
    ...rowToTrack(row),
    localUri: row.local_uri,
    extension: row.extension,
    fileSize: row.file_size,
    createdAt: row.created_at,
    loudnessDb:
      row.loudness_db == null || !Number.isFinite(row.loudness_db)
        ? null
        : row.loudness_db,
  };
}

function rowToPlaylist(row: PlaylistRow): Playlist {
  return {
    id: row.id,
    name: row.name,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    trackCount: row.track_count ?? 0,
  };
}

function getDb(): SQLiteDatabase {
  if (database) {
    return database;
  }

  const db = openDatabaseSync(DATABASE_NAME);
  db.execSync(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS favorites (
      id TEXT PRIMARY KEY NOT NULL,
      title TEXT NOT NULL,
      artist TEXT NOT NULL,
      album TEXT NOT NULL,
      duration REAL NOT NULL DEFAULT 0,
      artwork TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS downloads (
      id TEXT PRIMARY KEY NOT NULL,
      title TEXT NOT NULL,
      artist TEXT NOT NULL,
      album TEXT NOT NULL,
      duration REAL NOT NULL DEFAULT 0,
      artwork TEXT NOT NULL DEFAULT '',
      local_uri TEXT NOT NULL,
      extension TEXT NOT NULL DEFAULT 'm4a',
      file_size INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_favorites_created_at
      ON favorites (created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_downloads_created_at
      ON downloads (created_at DESC);
    CREATE TABLE IF NOT EXISTS playlists (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS playlist_tracks (
      playlist_id TEXT NOT NULL,
      track_id TEXT NOT NULL,
      position INTEGER NOT NULL DEFAULT 0,
      title TEXT NOT NULL,
      artist TEXT NOT NULL,
      album TEXT NOT NULL,
      duration REAL NOT NULL DEFAULT 0,
      artwork TEXT NOT NULL DEFAULT '',
      added_at INTEGER NOT NULL,
      PRIMARY KEY (playlist_id, track_id)
    );
    CREATE INDEX IF NOT EXISTS idx_playlist_tracks_position
      ON playlist_tracks (playlist_id, position);
    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY NOT NULL,
      value TEXT NOT NULL
    );
  `);

  ensureColumn(db, 'downloads', 'loudness_db', 'REAL');
  ensureColumn(db, 'favorites', 'explicit', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(db, 'downloads', 'explicit', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(db, 'playlist_tracks', 'explicit', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(db, 'favorites', 'youtube_url', 'TEXT');
  ensureColumn(db, 'downloads', 'youtube_url', 'TEXT');
  ensureColumn(db, 'playlist_tracks', 'youtube_url', 'TEXT');

  database = db;
  return db;
}

function ensureColumn(
  db: SQLiteDatabase,
  table: string,
  column: string,
  declaration: string
): void {
  const columns = db.getAllSync<{ name: string }>(
    `PRAGMA table_info(${table})`
  );

  if (columns.some((item) => item.name === column)) {
    return;
  }

  db.execSync(`ALTER TABLE ${table} ADD COLUMN ${column} ${declaration}`);
}

/* ------------------------------------------------------------------ */
/* Favorites                                                           */
/* ------------------------------------------------------------------ */

export function getFavoriteTracks(): Track[] {
  const rows = getDb().getAllSync<FavoriteRow>(
    'SELECT * FROM favorites ORDER BY created_at DESC'
  );

  return rows.map(rowToTrack);
}

export function isFavorite(id: string): boolean {
  const row = getDb().getFirstSync<{ total: number }>(
    'SELECT COUNT(*) AS total FROM favorites WHERE id = ?',
    id
  );

  return (row?.total ?? 0) > 0;
}

export function addFavorite(track: Track): void {
  getDb().runSync(
    `INSERT OR REPLACE INTO favorites
      (id, title, artist, album, duration, artwork, explicit, youtube_url, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    track.id,
    track.title,
    track.artist,
    track.album,
    track.duration,
    track.artwork,
    track.explicit ? 1 : 0,
    track.youtubeUrl ?? null,
    Date.now()
  );
}

export function removeFavorite(id: string): void {
  getDb().runSync('DELETE FROM favorites WHERE id = ?', id);
}

/** Returns the new favorite state. */
export function toggleFavorite(track: Track): boolean {
  if (isFavorite(track.id)) {
    removeFavorite(track.id);
    return false;
  }

  addFavorite(track);
  return true;
}

/* ------------------------------------------------------------------ */
/* Offline downloads                                                   */
/* ------------------------------------------------------------------ */

export function getDownloads(): DownloadEntry[] {
  const rows = getDb().getAllSync<DownloadRow>(
    'SELECT * FROM downloads ORDER BY created_at DESC'
  );

  return rows.map(rowToDownload);
}

export function getDownload(id: string): DownloadEntry | null {
  const row = getDb().getFirstSync<DownloadRow>(
    'SELECT * FROM downloads WHERE id = ?',
    id
  );

  return row ? rowToDownload(row) : null;
}

export function saveDownload(
  track: Track,
  localUri: string,
  extension: string,
  fileSize: number,
  loudnessDb: number | null = null
): void {
  getDb().runSync(
    `INSERT OR REPLACE INTO downloads
      (id, title, artist, album, duration, artwork, explicit, youtube_url, local_uri, extension, file_size, created_at, loudness_db)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    track.id,
    track.title,
    track.artist,
    track.album,
    track.duration,
    track.artwork,
    track.explicit ? 1 : 0,
    track.youtubeUrl ?? null,
    localUri,
    extension,
    fileSize,
    Date.now(),
    loudnessDb
  );
}

const NORMALIZE_VOLUME_KEY = 'normalizeVolume';

/** On by default until the user turns it off. */
export function getNormalizeVolumeEnabled(): boolean {
  const row = getDb().getFirstSync<{ value: string }>(
    'SELECT value FROM app_settings WHERE key = ?',
    NORMALIZE_VOLUME_KEY
  );

  if (!row) {
    return true;
  }

  return row.value !== '0';
}

export function setNormalizeVolumeEnabled(enabled: boolean): void {
  getDb().runSync(
    'INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)',
    NORMALIZE_VOLUME_KEY,
    enabled ? '1' : '0'
  );
}

export function removeDownload(id: string): void {
  getDb().runSync('DELETE FROM downloads WHERE id = ?', id);
}

/* ------------------------------------------------------------------ */
/* Playlists                                                           */
/* ------------------------------------------------------------------ */

function makePlaylistId(): string {
  return `pl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function getPlaylists(): Playlist[] {
  const rows = getDb().getAllSync<PlaylistRow>(
    `SELECT p.id, p.name, p.created_at, p.updated_at,
            COUNT(t.track_id) AS track_count
       FROM playlists p
       LEFT JOIN playlist_tracks t ON t.playlist_id = p.id
      GROUP BY p.id
      ORDER BY p.updated_at DESC`
  );

  return rows.map(rowToPlaylist);
}

export function getPlaylist(id: string): Playlist | null {
  const row = getDb().getFirstSync<PlaylistRow>(
    `SELECT p.id, p.name, p.created_at, p.updated_at,
            COUNT(t.track_id) AS track_count
       FROM playlists p
       LEFT JOIN playlist_tracks t ON t.playlist_id = p.id
      WHERE p.id = ?
      GROUP BY p.id`,
    id
  );

  return row ? rowToPlaylist(row) : null;
}

export function createPlaylist(name: string): Playlist {
  const now = Date.now();
  const playlist: Playlist = {
    id: makePlaylistId(),
    name: name.trim() || 'Mi lista',
    createdAt: now,
    updatedAt: now,
    trackCount: 0,
  };

  getDb().runSync(
    `INSERT INTO playlists (id, name, created_at, updated_at)
     VALUES (?, ?, ?, ?)`,
    playlist.id,
    playlist.name,
    playlist.createdAt,
    playlist.updatedAt
  );

  return playlist;
}

export function renamePlaylist(id: string, name: string): void {
  const trimmed = name.trim();

  if (!trimmed) {
    return;
  }

  getDb().runSync(
    'UPDATE playlists SET name = ?, updated_at = ? WHERE id = ?',
    trimmed,
    Date.now(),
    id
  );
}

export function deletePlaylist(id: string): void {
  const db = getDb();
  db.runSync('DELETE FROM playlist_tracks WHERE playlist_id = ?', id);
  db.runSync('DELETE FROM playlists WHERE id = ?', id);
}

export function getPlaylistTracks(playlistId: string): Track[] {
  const rows = getDb().getAllSync<PlaylistTrackRow>(
    `SELECT playlist_id, track_id, position, title, artist, album, duration,
            artwork, explicit, youtube_url, added_at AS created_at
       FROM playlist_tracks
      WHERE playlist_id = ?
      ORDER BY position ASC, added_at ASC`,
    playlistId
  );

  return rows.map((row) => rowToTrack({ ...row, id: row.track_id }));
}

/** Tracks of every playlist, keyed by playlist id. */
export function getAllPlaylistTracks(): Record<string, Track[]> {
  const rows = getDb().getAllSync<PlaylistTrackRow>(
    `SELECT playlist_id, track_id, position, title, artist, album, duration,
            artwork, explicit, youtube_url, added_at AS created_at
       FROM playlist_tracks
      ORDER BY playlist_id, position ASC, added_at ASC`
  );

  const grouped: Record<string, Track[]> = {};

  for (const row of rows) {
    const list = grouped[row.playlist_id] ?? [];
    list.push(rowToTrack({ ...row, id: row.track_id }));
    grouped[row.playlist_id] = list;
  }

  return grouped;
}

/** Returns false when the track was already part of the playlist. */
export function addPlaylistTrack(playlistId: string, track: Track): boolean {
  const existing = getDb().getFirstSync<{ total: number }>(
    'SELECT COUNT(*) AS total FROM playlist_tracks WHERE playlist_id = ? AND track_id = ?',
    playlistId,
    track.id
  );

  if ((existing?.total ?? 0) > 0) {
    return false;
  }

  const next = getDb().getFirstSync<{ next: number }>(
    'SELECT COALESCE(MAX(position), -1) + 1 AS next FROM playlist_tracks WHERE playlist_id = ?',
    playlistId
  );

  const now = Date.now();

  getDb().runSync(
    `INSERT INTO playlist_tracks
      (playlist_id, track_id, position, title, artist, album, duration, artwork, explicit, youtube_url, added_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    playlistId,
    track.id,
    next?.next ?? 0,
    track.title,
    track.artist,
    track.album,
    track.duration,
    track.artwork,
    track.explicit ? 1 : 0,
    track.youtubeUrl ?? null,
    now
  );

  getDb().runSync(
    'UPDATE playlists SET updated_at = ? WHERE id = ?',
    now,
    playlistId
  );

  return true;
}

export function removePlaylistTrack(playlistId: string, trackId: string): void {
  getDb().runSync(
    'DELETE FROM playlist_tracks WHERE playlist_id = ? AND track_id = ?',
    playlistId,
    trackId
  );
  getDb().runSync(
    'UPDATE playlists SET updated_at = ? WHERE id = ?',
    Date.now(),
    playlistId
  );
}
