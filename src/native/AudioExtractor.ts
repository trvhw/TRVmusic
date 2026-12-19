import { NativeModules } from 'react-native';

import type { NormalizationResult, ResolvedAudio, Track } from '../types';

interface YoutubeTrackPayload {
  id?: string;
  title?: string;
  artist?: string;
  album?: string;
  duration?: number;
  artwork?: string;
  youtubeUrl?: string;
}

interface AudioExtractorNativeModule {
  getAudioStreamUrl(
    query: string,
    expectedArtist: string | null,
    expectedTitle: string | null,
    expectedDurationSec: number
  ): Promise<ResolvedAudio>;
  searchYouTubeTracks(query: string): Promise<YoutubeTrackPayload[]>;
  applyAudioNormalization(
    enabled: boolean,
    targetGainDb: number
  ): Promise<NormalizationResult>;
  setAudioNormalizationMode?(mode: string): void;
  setShowOverLockScreen(enabled: boolean): void;
}

export type AudioNormalizationMode = 'off' | 'balanced' | 'loud';

const nativeModule = NativeModules.AudioExtractorModule as
  | AudioExtractorNativeModule
  | undefined;

export function isAudioExtractorAvailable(): boolean {
  return nativeModule != null;
}

/**
 * Resolves a free-text query ("artist - title") to a direct, temporary audio
 * stream URL extracted from YouTube by the Kotlin NewPipe module.
 */
export async function getAudioStreamUrl(
  query: string,
  expectedArtist?: string | null,
  expectedTitle?: string | null,
  expectedDurationSec = 0
): Promise<ResolvedAudio> {
  if (!nativeModule) {
    throw new Error(
      'El módulo nativo AudioExtractorModule no está disponible. Compila la app de Android con expo run:android.'
    );
  }

  const artist = expectedArtist?.trim() || null;
  const title = expectedTitle?.trim() || null;
  const duration = Math.max(0, Math.round(expectedDurationSec || 0));

  try {
    return await nativeModule.getAudioStreamUrl(query, artist, title, duration);
  } catch (error) {
    const direct = /^https?:\/\//i.test(query.trim());
    const quoted = artist && title ? `${artist} "${title}" audio` : '';

    if (direct || !quoted || query.trim() === quoted) {
      throw error;
    }

    return nativeModule.getAudioStreamUrl(quoted, artist, title, duration);
  }
}

/** Unreleased songs, beefs and demos that are not in the Deezer catalog. */
export async function searchYouTubeTracks(query: string): Promise<Track[]> {
  const term = query.trim();

  if (!term) {
    return [];
  }

  if (!nativeModule?.searchYouTubeTracks) {
    throw new Error(
      'La búsqueda de YouTube no está disponible. Compila la app de Android de nuevo.'
    );
  }

  const rows = await nativeModule.searchYouTubeTracks(term);

  return rows.flatMap((row) => {
    if (!row.id || !row.title || !row.youtubeUrl) {
      return [];
    }

    return [
      {
        id: row.id,
        title: row.title,
        artist: row.artist || 'YouTube',
        album: row.album || 'YouTube',
        duration: row.duration ?? 0,
        artwork: row.artwork ?? '',
        explicit: false,
        youtubeUrl: row.youtubeUrl,
      },
    ];
  });
}

/**
 * Attaches Android DynamicsProcessing to the active player session.
 * Resolves with `mode: "volume"` when the effect cannot be created, so the
 * caller can fall back to TrackPlayer.setVolume().
 */
export async function applyAudioNormalization(
  enabled: boolean,
  targetGainDb: number
): Promise<NormalizationResult> {
  if (!nativeModule?.applyAudioNormalization) {
    return { mode: enabled ? 'volume' : 'off', gainDb: targetGainDb };
  }

  return nativeModule.applyAudioNormalization(enabled, targetGainDb);
}

/** Changes the native limiter profile without restarting playback. */
export function setAudioNormalizationMode(mode: AudioNormalizationMode): void {
  nativeModule?.setAudioNormalizationMode?.(mode);
}

/** Draws the gesture screen above the lock screen while that mode is open. */
export function setShowOverLockScreen(enabled: boolean): void {
  nativeModule?.setShowOverLockScreen?.(enabled);
}
