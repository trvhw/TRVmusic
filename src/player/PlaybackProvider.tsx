import * as FileSystem from 'expo-file-system';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  PermissionsAndroid,
  Platform,
  type Permission,
} from 'react-native';
import TrackPlayer, {
  Event,
  State,
  TrackType,
  useActiveTrack,
  usePlaybackState,
  useProgress,
  type AddTrack,
} from 'react-native-track-player';

import {
  addPlaylistTrack,
  createPlaylist as createPlaylistRow,
  deletePlaylist as deletePlaylistRow,
  getAllPlaylistTracks,
  getDownload,
  getDownloads,
  getFavoriteTracks,
  getPlaylistTracks,
  getPlaylists,
  removeDownload as removeDownloadRow,
  removePlaylistTrack as removePlaylistTrackRow,
  renamePlaylist as renamePlaylistRow,
  saveDownload,
  toggleFavorite as toggleFavoriteRow,
} from '../db/database';
import {
  applyAudioNormalization,
  getAudioStreamUrl,
  setAudioNormalizationMode,
  type AudioNormalizationMode,
} from '../native/AudioExtractor';
import {
  DEFAULT_AUDIO_NORM_MODE,
  getAudioNormMode,
  saveAudioNormMode,
} from '../storage/audioNormMode';
import type { DownloadEntry, PlayMode, Playlist, ResolvedAudio, Track } from '../types';
import { errorMessage, safeFileName } from '../utils/format';
import { shuffle } from '../utils/shuffle';
import { setupPlayer, setVolumeSkipHandler } from './trackService';
import {
  calculateNormalizedGain,
  gainDbToPlayerVolume,
} from './volumeNormalizer';

const STREAM_CACHE_TTL_MS = 10 * 60 * 1000;
const STREAM_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const STREAM_REFERER = 'https://www.youtube.com/';

function streamHeaders(userAgent: string): Record<string, string> {
  return {
    'User-Agent': userAgent,
    Referer: STREAM_REFERER,
  };
}

function playbackQuery(track: Track): string {
  const direct = track.youtubeUrl?.trim();

  if (direct && /^https?:\/\//i.test(direct)) {
    return direct;
  }

  return `${track.artist} - ${track.title}`;
}

function isWebmExtension(extension: string | undefined): boolean {
  const normalized = (extension ?? '').toLowerCase();
  return normalized.includes('webm') || normalized.includes('opus');
}

function getDownloadDirectory(): string {
  const baseDirectory =
    FileSystem.documentDirectory ?? FileSystem.cacheDirectory;

  if (!baseDirectory) {
    throw new Error('El almacenamiento del dispositivo no está disponible');
  }

  return `${baseDirectory}downloads/`;
}

interface CachedStream {
  track: AddTrack;
  expiresAt: number;
}

interface StreamOption {
  url: string;
  extension: string;
}

interface StreamChoice {
  options: StreamOption[];
  nextIndex: number;
  userAgent: string;
  track: AddTrack;
  reextracted?: boolean;
}

function collectStreamOptions(audio: ResolvedAudio): StreamOption[] {
  const urls = (audio.streamUrls ?? []).filter((url) => url.length > 0);
  const fromList = urls.map((url, index) => ({
    url,
    extension: audio.streamExtensions?.[index] || audio.extension || 'm4a',
  }));
  const options = fromList.length > 0
    ? fromList
    : [{ url: audio.streamUrl, extension: audio.extension || 'm4a' }];

  if (
    audio.fallbackUrl &&
    !options.some((option) => option.url === audio.fallbackUrl)
  ) {
    options.push({ url: audio.fallbackUrl, extension: 'm4a' });
  }

  return options.slice(0, 3);
}

interface PlaybackContextValue {
  ready: boolean;
  currentTrack?: Track;
  queue: Track[];
  queueIndex: number;
  /** Where the current queue comes from: a playlist name, or null. */
  queueTitle: string | null;
  isPlaying: boolean;
  isBuffering: boolean;
  loadingTrackId: string | null;
  position: number;
  duration: number;
  buffered: number;
  error: string | null;
  clearError: () => void;
  favorites: Track[];
  favoriteIds: Set<string>;
  downloads: DownloadEntry[];
  downloadingProgress: Record<string, number>;
  playlists: Playlist[];
  playlistTracks: Record<string, Track[]>;
  addToPlaylistTarget: Track | null;
  playTrack: (
    track: Track,
    list?: Track[],
    sourceTitle?: string | null
  ) => Promise<void>;
  togglePlayPause: () => Promise<void>;
  next: () => Promise<void>;
  previous: () => Promise<void>;
  seekTo: (position: number) => Promise<void>;
  toggleFavorite: (track: Track) => void;
  downloadTrack: (track: Track) => Promise<void>;
  removeDownloaded: (track: Track) => Promise<void>;
  createPlaylist: (name: string) => Playlist;
  renamePlaylist: (id: string, name: string) => void;
  deletePlaylist: (id: string) => void;
  addTrackToPlaylist: (playlistId: string, track: Track) => boolean;
  removeTrackFromPlaylist: (playlistId: string, trackId: string) => void;
  playPlaylist: (playlistId: string, mode: PlayMode) => Promise<void>;
  openAddToPlaylist: (track: Track) => void;
  closeAddToPlaylist: () => void;
  audioNormMode: AudioNormalizationMode;
  setAudioNormMode: (mode: AudioNormalizationMode) => void;
}

const PlaybackContext = createContext<PlaybackContextValue | null>(null);

async function requestNotificationPermission(): Promise<void> {
  if (Platform.OS !== 'android' || Number(Platform.Version) < 33) {
    return;
  }

  try {
    await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS as Permission
    );
  } catch {
    // The notification is optional: playback keeps working without it.
  }
}

export function PlaybackProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [queue, setQueue] = useState<Track[]>([]);
  const [queueIndex, setQueueIndex] = useState(-1);
  const [queueTitle, setQueueTitle] = useState<string | null>(null);
  const [loadingTrackId, setLoadingTrackId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [favorites, setFavorites] = useState<Track[]>([]);
  const [downloads, setDownloads] = useState<DownloadEntry[]>([]);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [playlistTracks, setPlaylistTracks] = useState<
    Record<string, Track[]>
  >({});
  const [addToPlaylistTarget, setAddToPlaylistTarget] = useState<Track | null>(
    null
  );
  const [audioNormMode, setAudioNormModeState] = useState<AudioNormalizationMode>(
    DEFAULT_AUDIO_NORM_MODE
  );
  const audioNormRef = useRef<AudioNormalizationMode>(DEFAULT_AUDIO_NORM_MODE);
  const loudnessByTrack = useRef<Map<string, number | null>>(new Map());
  const [downloadingProgress, setDownloadingProgress] = useState<
    Record<string, number>
  >({});

  const queueRef = useRef<Track[]>([]);
  const queueIndexRef = useRef(-1);
  const streamCache = useRef<Map<string, CachedStream>>(new Map());
  const streamChoices = useRef<Map<string, StreamChoice>>(new Map());
  const switchingStream = useRef(false);
  const prefetching = useRef<Set<string>>(new Set());
  const requestToken = useRef(0);
  const sessionToken = useRef(0);

  const playback = usePlaybackState();
  const activeTrack = useActiveTrack();
  const progress = useProgress(500);

  const playbackState = playback.state;
  const isPlaying = playbackState === State.Playing;
  const isBuffering =
    playbackState === State.Buffering || playbackState === State.Loading;

  const favoriteIds = useMemo(
    () => new Set(favorites.map((track) => track.id)),
    [favorites]
  );

  const downloadedIds = useMemo(
    () => new Set(downloads.map((track) => track.id)),
    [downloads]
  );

  const currentTrack = useMemo<Track | undefined>(() => {
    if (!activeTrack) {
      return undefined;
    }

    const queued = queueRef.current.find((item) => item.id === activeTrack.id);

    return {
      id: String(activeTrack.id ?? ''),
      title: activeTrack.title ?? 'Desconocido',
      artist: activeTrack.artist ?? 'Artista desconocido',
      album: activeTrack.album ?? '',
      duration: activeTrack.duration ?? 0,
      artwork:
        typeof activeTrack.artwork === 'string' ? activeTrack.artwork : '',
      explicit: queued?.explicit ?? false,
      youtubeUrl: queued?.youtubeUrl,
    };
  }, [activeTrack]);

  const duration = progress.duration || currentTrack?.duration || 0;

  const setQueueState = useCallback(
    (list: Track[], index: number, title: string | null = null) => {
      queueRef.current = list;
      queueIndexRef.current = index;
      setQueue(list);
      setQueueIndex(index);
      setQueueTitle(title);
    },
    []
  );

  const refreshFavorites = useCallback(() => {
    setFavorites(getFavoriteTracks());
  }, []);

  const refreshDownloads = useCallback(() => {
    setDownloads(getDownloads());
  }, []);

  const refreshPlaylists = useCallback(() => {
    setPlaylists(getPlaylists());
    setPlaylistTracks(getAllPlaylistTracks());
  }, []);

  useEffect(() => {
    void requestNotificationPermission();
    refreshFavorites();
    refreshDownloads();
    refreshPlaylists();

    void getAudioNormMode().then((savedMode) => {
      audioNormRef.current = savedMode;
      setAudioNormModeState(savedMode);
      setAudioNormalizationMode(savedMode);
    });

    let mounted = true;

    setupPlayer()
      .then(() => {
        if (mounted) setReady(true);
      })
      .catch((setupError: unknown) => {
        if (mounted) setError(errorMessage(setupError));
      });

    return () => {
      mounted = false;
    };
  }, [refreshFavorites, refreshDownloads, refreshPlaylists]);

  /**
   * ExoPlayer reports stream failures (403 on an expired URL, unsupported
   * codec, DNS errors) as events, not as promise rejections. Without this the
   * UI would look like it is playing while nothing comes out of the speaker.
   */
  useEffect(() => {
    const subscription = TrackPlayer.addEventListener(
      Event.PlaybackError,
      (event) => {
        void (async () => {
          if (switchingStream.current) {
            return;
          }

          const active = await TrackPlayer.getActiveTrack();
          const id = active?.id != null ? String(active.id) : '';
          const choice = streamChoices.current.get(id);
          const next = choice?.options[choice.nextIndex];

          if (!choice || !next) {
            const track = queueRef.current.find((item) => item.id === id);

            if (!track || choice?.reextracted) {
              const detail = event.message?.trim();
              setError(
                detail
                  ? `No se pudo reproducir el audio: ${detail}`
                  : 'No se pudo reproducir el audio. Prueba con otra canción.'
              );
              return;
            }

            switchingStream.current = true;
            try {
              const direct = track.youtubeUrl?.trim();
              const query =
                direct && /^https?:\/\//i.test(direct)
                  ? direct
                  : `${track.artist} - ${track.title} official audio`;
              const audio = await getAudioStreamUrl(
                query,
                track.artist,
                track.title,
                track.duration
              );
              const options = collectStreamOptions(audio);
              const first = options[0];

              if (!first?.url) {
                throw new Error('No se encontró otro audio del mismo artista');
              }

              const userAgent = audio.userAgent || STREAM_USER_AGENT;
              const replacement: AddTrack = {
                id: track.id,
                url: first.url,
                title: track.title || audio.title,
                artist: track.artist || audio.artist || '',
                album: track.album,
                artwork: track.artwork || audio.thumbnail || '',
                duration: audio.duration || track.duration,
                type: TrackType.Default,
                contentType: isWebmExtension(first.extension)
                  ? 'audio/webm'
                  : 'audio/mp4',
                userAgent,
                headers: streamHeaders(userAgent),
              };

              streamChoices.current.set(id, {
                options,
                nextIndex: 1,
                userAgent,
                track: replacement,
                reextracted: true,
              });
              streamCache.current.set(id, {
                track: replacement,
                expiresAt: Date.now() + STREAM_CACHE_TTL_MS,
              });

              setError(null);
              await TrackPlayer.load(replacement);
              await TrackPlayer.play();
            } catch (retryError) {
              setError(
                errorMessage(retryError) ||
                  'No se encontró la canción de este artista. Prueba con otra.'
              );
            } finally {
              switchingStream.current = false;
            }
            return;
          }

          switchingStream.current = true;
          choice.nextIndex += 1;
          const replacement: AddTrack = {
            ...choice.track,
            url: next.url,
            contentType: isWebmExtension(next.extension)
              ? 'audio/webm'
              : 'audio/mp4',
            userAgent: choice.userAgent,
            headers: streamHeaders(choice.userAgent),
          };
          choice.track = replacement;
          streamCache.current.set(id, {
            track: replacement,
            expiresAt: Date.now() + STREAM_CACHE_TTL_MS,
          });

          try {
            setError(null);
            await TrackPlayer.load(replacement);
            await TrackPlayer.play();
          } catch (retryError) {
            setError(errorMessage(retryError));
          } finally {
            switchingStream.current = false;
          }
        })();
      }
    );

    return () => {
      subscription.remove();
    };
  }, []);

  /** Keeps the queue index in sync when the native player changes track. */
  useEffect(() => {
    if (!activeTrack) {
      return;
    }

    const id = String(activeTrack.id ?? '');
    const index = queueRef.current.findIndex((track) => track.id === id);

    if (index >= 0) {
      queueIndexRef.current = index;
      setQueueIndex(index);
    }
  }, [activeTrack]);

  const resolveTrack = useCallback(async (track: Track): Promise<AddTrack> => {
    const cached = streamCache.current.get(track.id);

    if (cached && cached.expiresAt > Date.now()) {
      return cached.track;
    }

    const local = getDownload(track.id);

    if (local) {
      loudnessByTrack.current.set(track.id, local.loudnessDb);

      const playerTrack: AddTrack = {
        id: track.id,
        url: local.localUri,
        title: track.title,
        artist: track.artist,
        album: track.album,
        artwork: track.artwork,
        duration: local.duration || track.duration,
      };

      streamChoices.current.delete(track.id);
      streamCache.current.set(track.id, {
        track: playerTrack,
        expiresAt: Date.now() + 24 * 60 * 60 * 1000,
      });

      return playerTrack;
    }

    const audio = await getAudioStreamUrl(
      playbackQuery(track),
      track.artist,
      track.title,
      track.duration
    );

    if (!audio?.streamUrl) {
      throw new Error('El extractor no devolvió ninguna URL de audio');
    }

    loudnessByTrack.current.set(track.id, audio.loudnessDb ?? null);

    const options = collectStreamOptions(audio);
    const first = options[0];

    if (!first?.url) {
      throw new Error('El extractor no devolvió ninguna URL de audio');
    }

    const userAgent = audio.userAgent || STREAM_USER_AGENT;
    const extension = (first.extension ?? '').toLowerCase();

    const playerTrack: AddTrack = {
      id: track.id,
      url: first.url,
      title: track.title || audio.title,
      artist: track.artist || audio.artist || '',
      album: track.album,
      artwork: track.artwork || audio.thumbnail || '',
      duration: audio.duration || track.duration,
      type: TrackType.Default,
      contentType: isWebmExtension(extension) ? 'audio/webm' : 'audio/mp4',
      userAgent,
      headers: streamHeaders(userAgent),
    };

    streamChoices.current.set(track.id, {
      options,
      nextIndex: 1,
      userAgent,
      track: playerTrack,
    });

    streamCache.current.set(track.id, {
      track: playerTrack,
      expiresAt: Date.now() + STREAM_CACHE_TTL_MS,
    });

    return playerTrack;
  }, []);

  /**
   * Resolves the following track in the background and appends it to the
   * native queue, so the notification "next" button works instantly.
   */
  const prefetchNext = useCallback(
    async (index: number, list: Track[], session: number) => {
      const next = list[index];

      if (!next || prefetching.current.has(next.id)) {
        return;
      }

      prefetching.current.add(next.id);

      try {
        const nativeQueue = await TrackPlayer.getQueue();
        const alreadyQueued = nativeQueue.some(
          (item) => String(item.id) === next.id
        );

        if (alreadyQueued) {
          return;
        }

        const playerTrack = await resolveTrack(next);

        if (session !== sessionToken.current) {
          return;
        }

        // Resolve can take several seconds. The track may already be queued by
        // the time we get here (a manual skip, or the song ending meanwhile).
        const latestQueue = await TrackPlayer.getQueue();
        const queuedWhileResolving = latestQueue.some(
          (item) => String(item.id) === next.id
        );

        if (queuedWhileResolving) {
          return;
        }

        await TrackPlayer.add(playerTrack);
      } catch {
        // Prefetching is best effort: the real playback will retry it.
      } finally {
        prefetching.current.delete(next.id);
      }
    },
    [resolveTrack]
  );

  /**
   * The native queue only holds the current track and the one we prefetched.
   * ExoPlayer advances to that prefetched track on its own, but nothing asked
   * for the one after it, so playback stopped at the second song. Every time
   * the active track changes, line up whatever follows it.
   */
  useEffect(() => {
    if (!activeTrack) {
      return;
    }

    const id = String(activeTrack.id ?? '');
    const index = queueRef.current.findIndex((track) => track.id === id);

    if (index < 0 || index >= queueRef.current.length - 1) {
      return;
    }

    void prefetchNext(index + 1, queueRef.current, sessionToken.current);
  }, [activeTrack, prefetchNext]);

  const applyCurrentNormalization = useCallback(async (trackId?: string | null) => {
    const loudness =
      trackId != null ? loudnessByTrack.current.get(trackId) ?? null : null;
    const mode = audioNormRef.current;
    const enabled = mode !== 'off';
    const gain = enabled ? calculateNormalizedGain(loudness) : 0;

    try {
      setAudioNormalizationMode(mode);
      const result = await applyAudioNormalization(enabled, gain);
      const volume =
        !enabled || result.mode === 'dynamics' || result.mode === 'off'
          ? 1
          : gainDbToPlayerVolume(result.gainDb);

      await TrackPlayer.setVolume(volume);
    } catch (normalizeError) {
      console.warn(
        '[TRVmusic] normalización:',
        errorMessage(normalizeError)
      );
    }
  }, []);

  const startQueue = useCallback(
    async (collection: Track[], index: number, title: string | null) => {
      const track = collection[index];

      if (!track) {
        return;
      }

      const token = ++requestToken.current;
      const session = ++sessionToken.current;

      setQueueState(collection, index, title);
      setLoadingTrackId(track.id);
      setError(null);

      try {
        await setupPlayer();
        const playerTrack = await resolveTrack(track);

        if (token !== requestToken.current) {
          return;
        }

        await TrackPlayer.reset();
        await TrackPlayer.add(playerTrack);
        await TrackPlayer.play();
        void applyCurrentNormalization(track.id);

        void prefetchNext(index + 1, collection, session);
      } catch (playError) {
        if (token === requestToken.current) {
          console.warn('[TRVmusic] playTrack falló:', errorMessage(playError));
          setError(errorMessage(playError));
        }
      } finally {
        if (token === requestToken.current) {
          setLoadingTrackId(null);
        }
      }
    },
    [applyCurrentNormalization, prefetchNext, resolveTrack, setQueueState]
  );

  const playTrack = useCallback(
    async (track: Track, list?: Track[], sourceTitle?: string | null) => {
      const collection = list && list.length > 0 ? list : [track];
      let index = collection.findIndex((item) => item.id === track.id);

      if (index < 0) {
        index = 0;
      }

      await startQueue(collection, index, sourceTitle ?? null);
    },
    [startQueue]
  );

  /* ---------------------------------------------------------------- */
  /* Playlists                                                        */
  /* ---------------------------------------------------------------- */

  const createPlaylist = useCallback(
    (name: string) => {
      const playlist = createPlaylistRow(name);
      refreshPlaylists();
      return playlist;
    },
    [refreshPlaylists]
  );

  const renamePlaylist = useCallback(
    (id: string, name: string) => {
      renamePlaylistRow(id, name);
      refreshPlaylists();
    },
    [refreshPlaylists]
  );

  const deletePlaylist = useCallback(
    (id: string) => {
      deletePlaylistRow(id);
      refreshPlaylists();
    },
    [refreshPlaylists]
  );

  const addTrackToPlaylist = useCallback(
    (playlistId: string, track: Track) => {
      const added = addPlaylistTrack(playlistId, track);
      refreshPlaylists();
      return added;
    },
    [refreshPlaylists]
  );

  const removeTrackFromPlaylist = useCallback(
    (playlistId: string, trackId: string) => {
      removePlaylistTrackRow(playlistId, trackId);
      refreshPlaylists();
    },
    [refreshPlaylists]
  );

  const playPlaylist = useCallback(
    async (playlistId: string, mode: PlayMode) => {
      const stored = getPlaylistTracks(playlistId);

      if (stored.length === 0) {
        setError('Esta lista está vacía. Añade canciones antes de reproducirla.');
        return;
      }

      const meta = playlists.find((item) => item.id === playlistId);
      const list = mode === 'shuffle' ? shuffle(stored) : stored;

      await startQueue(list, 0, meta?.name ?? null);
    },
    [playlists, startQueue]
  );

  const openAddToPlaylist = useCallback((track: Track) => {
    setAddToPlaylistTarget(track);
  }, []);

  const closeAddToPlaylist = useCallback(() => {
    setAddToPlaylistTarget(null);
  }, []);

  const skipToQueueIndex = useCallback(
    async (targetIndex: number) => {
      const list = queueRef.current;
      const target = list[targetIndex];

      if (!target) {
        return;
      }

      // Invalidate any in-flight prefetch from the previous position so it
      // cannot append a stale track to the native queue.
      const session = ++sessionToken.current;

      setLoadingTrackId(target.id);
      setError(null);

      try {
        const nativeQueue = await TrackPlayer.getQueue();
        let position = nativeQueue.findIndex(
          (item) => String(item.id) === target.id
        );

        if (position < 0) {
          const playerTrack = await resolveTrack(target);
          // The background prefetch may have appended it in the meantime.
          const refreshedQueue = await TrackPlayer.getQueue();
          position = refreshedQueue.findIndex(
            (item) => String(item.id) === target.id
          );

          if (position < 0) {
            await TrackPlayer.add(playerTrack);
            position = (await TrackPlayer.getQueue()).findIndex(
              (item) => String(item.id) === target.id
            );
          }
        }

        if (position >= 0) {
          await TrackPlayer.skip(position);
          await TrackPlayer.play();
          void applyCurrentNormalization(target.id);
        }

        queueIndexRef.current = targetIndex;
        setQueueIndex(targetIndex);
        void prefetchNext(targetIndex + 1, list, session);
      } catch (skipError) {
        setError(errorMessage(skipError));
      } finally {
        setLoadingTrackId(null);
      }
    },
    [applyCurrentNormalization, prefetchNext, resolveTrack]
  );

  /**
   * If the prefetched URL is not ready when the current song ends, ExoPlayer
   * stops instead of waiting. Pick the playback back up from the logical queue.
   */
  useEffect(() => {
    const subscription = TrackPlayer.addEventListener(
      Event.PlaybackQueueEnded,
      () => {
        const nextIndex = queueIndexRef.current + 1;

        if (!queueRef.current[nextIndex]) {
          return;
        }

        void (async () => {
          const playbackState = await TrackPlayer.getPlaybackState();

          if (
            playbackState.state === State.Playing ||
            playbackState.state === State.Buffering ||
            playbackState.state === State.Loading
          ) {
            return;
          }

          await skipToQueueIndex(nextIndex);
        })();
      }
    );

    return () => {
      subscription.remove();
    };
  }, [skipToQueueIndex]);

  useEffect(() => {
    const id = activeTrack?.id;
    if (!id) {
      return;
    }

    void applyCurrentNormalization(String(id));
  }, [activeTrack, applyCurrentNormalization, audioNormMode]);

  const setAudioNormMode = useCallback(
    (mode: AudioNormalizationMode) => {
      audioNormRef.current = mode;
      setAudioNormModeState(mode);
      setAudioNormalizationMode(mode);
      void saveAudioNormMode(mode);

      const playingId =
        activeTrack?.id ??
        queueRef.current[queueIndexRef.current]?.id ??
        null;
      void applyCurrentNormalization(playingId ? String(playingId) : null);
    },
    [activeTrack, applyCurrentNormalization]
  );

  const next = useCallback(async () => {
    await skipToQueueIndex(queueIndexRef.current + 1);
  }, [skipToQueueIndex]);

  const previous = useCallback(async () => {
    const currentPosition = progress.position;

    if (currentPosition > 3) {
      await TrackPlayer.seekTo(0);
      return;
    }

    await skipToQueueIndex(queueIndexRef.current - 1);
  }, [progress.position, skipToQueueIndex]);

  const togglePlayPause = useCallback(async () => {
    if (!activeTrack) {
      return;
    }

    if (playbackState === State.Playing) {
      await TrackPlayer.pause();
      return;
    }

    if (playbackState === State.Ended) {
      await TrackPlayer.seekTo(0);
      await TrackPlayer.play();
      return;
    }

    if (playbackState === State.Error) {
      await TrackPlayer.retry().catch(() => TrackPlayer.play());
      return;
    }

    await TrackPlayer.play();
  }, [activeTrack, playbackState]);

  useEffect(() => {
    setVolumeSkipHandler((direction) => {
      if (direction === 'next') {
        void next();
        return;
      }

      void previous();
    });

    return () => setVolumeSkipHandler(null);
  }, [next, previous]);

  const seekTo = useCallback(async (position: number) => {
    await TrackPlayer.seekTo(Math.max(0, position));
  }, []);

  const toggleFavorite = useCallback(
    (track: Track) => {
      toggleFavoriteRow(track);
      refreshFavorites();
    },
    [refreshFavorites]
  );

  const downloadTrack = useCallback(
    async (track: Track) => {
      if (downloadedIds.has(track.id) || downloadingProgress[track.id] != null) {
        return;
      }

      setError(null);
      setDownloadingProgress((previous) => ({ ...previous, [track.id]: 0 }));

      try {
        const audio = await getAudioStreamUrl(
      playbackQuery(track),
      track.artist,
      track.title,
      track.duration
    );

        if (!audio?.streamUrl) {
          throw new Error('El extractor no devolvió ninguna URL de audio');
        }

        const extension = (audio.extension || 'm4a').replace(/^\./, '');
        const downloadDirectory = getDownloadDirectory();

        await FileSystem.makeDirectoryAsync(downloadDirectory, {
          intermediates: true,
        });

        const target = `${downloadDirectory}${safeFileName(track.id)}.${extension}`;

        const resumable = FileSystem.createDownloadResumable(
          audio.streamUrl,
          target,
          {},
          (downloadProgress) => {
            const total = downloadProgress.totalBytesExpectedToWrite;
            const written = downloadProgress.totalBytesWritten;
            const ratio = total > 0 ? written / total : 0;

            setDownloadingProgress((previous) => ({
              ...previous,
              [track.id]: Math.min(0.99, ratio),
            }));
          }
        );

        const result = await resumable.downloadAsync();

        if (!result || (result.status !== 200 && result.status !== 206)) {
          throw new Error(
            `La descarga falló (HTTP ${result?.status ?? 'desconocido'})`
          );
        }

        const info = await FileSystem.getInfoAsync(result.uri);
        const fileSize = info.exists ? info.size : 0;

        saveDownload(
          track,
          result.uri,
          extension,
          fileSize,
          audio.loudnessDb ?? null
        );
        loudnessByTrack.current.set(track.id, audio.loudnessDb ?? null);

        // Force the next play to use the local file.
        streamCache.current.delete(track.id);
        refreshDownloads();
        setDownloadingProgress((previous) => ({ ...previous, [track.id]: 1 }));
      } catch (downloadError) {
        setError(errorMessage(downloadError));
      } finally {
        setDownloadingProgress((previous) => {
          const nextProgress = { ...previous };
          delete nextProgress[track.id];
          return nextProgress;
        });
      }
    },
    [downloadedIds, downloadingProgress, refreshDownloads]
  );

  const removeDownloaded = useCallback(
    async (track: Track) => {
      const entry = getDownload(track.id);

      if (!entry) {
        return;
      }

      try {
        await FileSystem.deleteAsync(entry.localUri, { idempotent: true });
      } catch {
        // Ignore missing files: the row still has to go away.
      }

      removeDownloadRow(track.id);
      streamCache.current.delete(track.id);
      refreshDownloads();
    },
    [refreshDownloads]
  );

  const value = useMemo<PlaybackContextValue>(
    () => ({
      ready,
      currentTrack,
      queue,
      queueIndex,
      queueTitle,
      isPlaying,
      isBuffering,
      loadingTrackId,
      position: progress.position,
      duration,
      buffered: progress.buffered,
      error,
      clearError: () => setError(null),
      favorites,
      favoriteIds,
      downloads,
      downloadingProgress,
      playlists,
      playlistTracks,
      addToPlaylistTarget,
      playTrack,
      togglePlayPause,
      next,
      previous,
      seekTo,
      toggleFavorite,
      downloadTrack,
      removeDownloaded,
      createPlaylist,
      renamePlaylist,
      deletePlaylist,
      addTrackToPlaylist,
      removeTrackFromPlaylist,
      playPlaylist,
      openAddToPlaylist,
      closeAddToPlaylist,
      audioNormMode,
      setAudioNormMode,
    }),
    [
      ready,
      currentTrack,
      queue,
      queueIndex,
      queueTitle,
      isPlaying,
      isBuffering,
      loadingTrackId,
      progress.position,
      progress.buffered,
      duration,
      error,
      favorites,
      favoriteIds,
      downloads,
      downloadingProgress,
      playlists,
      playlistTracks,
      addToPlaylistTarget,
      playTrack,
      togglePlayPause,
      next,
      previous,
      seekTo,
      toggleFavorite,
      downloadTrack,
      removeDownloaded,
      createPlaylist,
      renamePlaylist,
      deletePlaylist,
      addTrackToPlaylist,
      removeTrackFromPlaylist,
      playPlaylist,
      openAddToPlaylist,
      closeAddToPlaylist,
      audioNormMode,
      setAudioNormMode,
    ]
  );

  return (
    <PlaybackContext.Provider value={value}>
      {children}
    </PlaybackContext.Provider>
  );
}

export function usePlayback(): PlaybackContextValue {
  const context = useContext(PlaybackContext);

  if (!context) {
    throw new Error('usePlayback debe usarse dentro de <PlaybackProvider>');
  }

  return context;
}
