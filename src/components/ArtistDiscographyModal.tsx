import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  FlatList,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { getArtistAlbums, getArtistTopTracks } from '../api/deezer';
import { TrackRow } from './TrackRow';
import { usePlayback } from '../player/PlaybackProvider';
import { colors, radius } from '../theme';
import type { AlbumSummary, ArtistSummary, Track } from '../types';
import { errorMessage, formatCompactCount } from '../utils/format';
import { AlbumDetailModal } from './AlbumDetailModal';

interface ArtistDiscographyModalProps {
  artist: ArtistSummary | null;
  onClose: () => void;
}

interface DiscographySection {
  title: string;
  data: AlbumSummary[];
}

type DiscographyRow =
  | { kind: 'header'; key: string; title: string }
  | { kind: 'album'; key: string; album: AlbumSummary };

const SINGLE_TYPES = new Set(['single', 'ep']);
const POPULAR_PREVIEW = 5;

const RECORD_LABEL: Record<string, string> = {
  album: 'Álbum',
  ep: 'EP',
  compile: 'Recopilatorio',
  single: 'Sencillo',
};

function recordLabel(recordType: string): string {
  return RECORD_LABEL[recordType] ?? 'Lanzamiento';
}

function byDateDesc(left: AlbumSummary, right: AlbumSummary): number {
  return right.releaseDate.localeCompare(left.releaseDate);
}

export function ArtistDiscographyModal({
  artist,
  onClose,
}: ArtistDiscographyModalProps) {
  const insets = useSafeAreaInsets();
  const {
    playTrack,
    currentTrack,
    isPlaying,
    loadingTrackId,
    favoriteIds,
    downloads,
  } = usePlayback();
  const [albums, setAlbums] = useState<AlbumSummary[]>([]);
  const [topTracks, setTopTracks] = useState<Track[]>([]);
  const [topsLoading, setTopsLoading] = useState(false);
  const [topError, setTopError] = useState<string | null>(null);
  const [showAllPopular, setShowAllPopular] = useState(false);
  const [startingMix, setStartingMix] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);
  const [openAlbum, setOpenAlbum] = useState<AlbumSummary | null>(null);
  const [newestFirst, setNewestFirst] = useState(true);

  const artistId = artist?.id ?? null;

  useEffect(() => {
    if (!artist || openAlbum) {
      return;
    }

    const subscription = BackHandler.addEventListener(
      'hardwareBackPress',
      () => {
        onClose();
        return true;
      }
    );

    return () => subscription.remove();
  }, [artist, openAlbum, onClose]);

  useEffect(() => {
    if (!artistId) {
      setAlbums([]);
      setTopTracks([]);
      setError(null);
      setTopError(null);
      setLoading(false);
      setTopsLoading(false);
      setShowAllPopular(false);
      setOpenAlbum(null);
      return;
    }

    let active = true;
    setLoading(true);
    setTopsLoading(true);
    setError(null);
    setTopError(null);
    setAlbums([]);
    setTopTracks([]);
    setShowAllPopular(false);

    getArtistAlbums(artistId)
      .then((discography) => {
        if (active) {
          setAlbums(discography);
        }
      })
      .catch((loadError: unknown) => {
        if (active) {
          setError(errorMessage(loadError));
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    getArtistTopTracks(artistId, 30)
      .then((popular) => {
        if (active) {
          setTopTracks(popular);
        }
      })
      .catch((loadError: unknown) => {
        if (active) {
          setTopError(errorMessage(loadError));
        }
      })
      .finally(() => {
        if (active) {
          setTopsLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [artistId, retryKey]);

  const sections = useMemo<DiscographySection[]>(() => {
    const compare = newestFirst
      ? byDateDesc
      : (left: AlbumSummary, right: AlbumSummary) =>
          left.releaseDate.localeCompare(right.releaseDate);

    const groups: DiscographySection[] = [
      {
        title: 'Álbumes de estudio',
        data: albums.filter((album) => album.recordType === 'album').sort(compare),
      },
      {
        title: 'Singles y EPs',
        data: albums
          .filter((album) => SINGLE_TYPES.has(album.recordType))
          .sort(compare),
      },
      {
        title: 'Recopilatorios',
        data: albums
          .filter((album) => album.recordType === 'compile')
          .sort(compare),
      },
      {
        title: 'Otros',
        data: albums
          .filter(
            (album) =>
              album.recordType !== 'album' &&
              album.recordType !== 'compile' &&
              !SINGLE_TYPES.has(album.recordType)
          )
          .sort(compare),
      },
    ];

    return groups.filter((section) => section.data.length > 0);
  }, [albums, newestFirst]);

  const rows = useMemo(() => {
    const flat: DiscographyRow[] = [];

    for (const section of sections) {
      flat.push({
        kind: 'header',
        key: `header-${section.title}`,
        title: section.title,
      });

      for (const album of section.data) {
        flat.push({
          kind: 'album',
          key: `album-${album.id}`,
          album,
        });
      }
    }

    return flat;
  }, [sections]);

  const yearOf = (album: AlbumSummary) => album.releaseDate.slice(0, 4);
  const downloadedIds = new Set(downloads.map((entry) => entry.id));
  const visiblePopular = showAllPopular
    ? topTracks
    : topTracks.slice(0, POPULAR_PREVIEW);
  const mixTitle = artist ? `Mix de ${artist.name}` : 'Top Mix';

  async function playTopMix() {
    const first = topTracks[0];

    if (!first) {
      return;
    }

    setStartingMix(true);

    try {
      await playTrack(first, topTracks, mixTitle);
    } catch (playError: unknown) {
      setTopError(errorMessage(playError));
    } finally {
      setStartingMix(false);
    }
  }

  if (!artist) {
    return null;
  }

  return (
      <View style={styles.container}>
        <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
          <Pressable
            onPress={onClose}
            hitSlop={12}
            style={styles.headerButton}
            accessibilityRole="button"
            accessibilityLabel="Volver a la búsqueda"
          >
            <Ionicons name="chevron-down" size={26} color={colors.text} />
          </Pressable>

          <View style={styles.headerCenter}>
            <Text style={styles.headerEyebrow}>ARTISTA</Text>
            <Text style={styles.headerTitle} numberOfLines={1}>
              {artist?.name ?? 'Artista'}
            </Text>
          </View>

          <View style={styles.headerButton} />
        </View>

        <FlatList
          data={rows}
          keyExtractor={(item) => item.key}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: 36 },
          ]}
          ListHeaderComponent={
            <View style={styles.hero}>
              {artist?.picture ? (
                <Image source={{ uri: artist.picture }} style={styles.picture} />
              ) : (
                <View style={[styles.picture, styles.pictureFallback]}>
                  <Ionicons name="person" size={42} color={colors.textMuted} />
                </View>
              )}

              <Text style={styles.name}>{artist?.name}</Text>
              <Text style={styles.meta}>
                {artist
                  ? `${formatCompactCount(artist.fanCount)} seguidores`
                  : ''}
                {albums.length > 0
                  ? ` · ${albums.length} ${albums.length === 1 ? 'lanzamiento' : 'lanzamientos'}`
                  : ''}
              </Text>

              <Pressable
                onPress={() => void playTopMix()}
                disabled={topsLoading || topTracks.length === 0 || startingMix}
                style={({ pressed }) => [
                  styles.mixButton,
                  (topsLoading || topTracks.length === 0) && styles.mixButtonDisabled,
                  pressed && topTracks.length > 0 && styles.mixButtonPressed,
                ]}
                accessibilityRole="button"
                accessibilityLabel="Reproducir Top Mix de 30 canciones"
              >
                {topsLoading || startingMix ? (
                  <ActivityIndicator color={colors.background} />
                ) : (
                  <Ionicons name="play" size={18} color={colors.background} />
                )}
                <Text style={styles.mixButtonText}>Reproducir Top Mix (30)</Text>
              </Pressable>

              <View style={styles.popular}>
                <Text style={styles.sectionTitle}>Populares</Text>
                {topsLoading ? (
                  <ActivityIndicator color={colors.accent} style={styles.spinner} />
                ) : topError ? (
                  <Text style={styles.messageText}>{topError}</Text>
                ) : topTracks.length === 0 ? (
                  <Text style={styles.messageText}>
                    No hay temas populares de este artista.
                  </Text>
                ) : (
                  visiblePopular.map((track, index) => (
                    <TrackRow
                      key={track.id}
                      track={track}
                      rank={index + 1}
                      onPress={(selected) =>
                        void playTrack(selected, topTracks, mixTitle)
                      }
                      isActive={currentTrack?.id === track.id}
                      isPlaying={isPlaying}
                      isLoading={loadingTrackId === track.id}
                      isFavorite={favoriteIds.has(track.id)}
                      isDownloaded={downloadedIds.has(track.id)}
                    />
                  ))
                )}
                {topTracks.length > POPULAR_PREVIEW ? (
                  <Pressable
                    onPress={() => setShowAllPopular((open) => !open)}
                    style={styles.expandButton}
                    accessibilityRole="button"
                  >
                    <Text style={styles.expandText}>
                      {showAllPopular
                        ? 'Ver menos'
                        : `Ver las ${topTracks.length} canciones`}
                    </Text>
                  </Pressable>
                ) : null}
              </View>

              {albums.length > 0 ? (
                <View style={styles.sortRow}>
                  <Pressable
                    onPress={() => setNewestFirst(true)}
                    style={[
                      styles.sortChip,
                      newestFirst && styles.sortChipActive,
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel="Ordenar del más reciente al más antiguo"
                  >
                    <Text
                      style={[
                        styles.sortText,
                        newestFirst && styles.sortTextActive,
                      ]}
                    >
                      Recientes
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => setNewestFirst(false)}
                    style={[
                      styles.sortChip,
                      !newestFirst && styles.sortChipActive,
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel="Ordenar del más antiguo al más reciente"
                  >
                    <Text
                      style={[
                        styles.sortText,
                        !newestFirst && styles.sortTextActive,
                      ]}
                    >
                      Antiguos
                    </Text>
                  </Pressable>
                </View>
              ) : null}

              {loading ? (
                <ActivityIndicator
                  color={colors.accent}
                  style={styles.spinner}
                />
              ) : null}

              {error ? (
                <View style={styles.messageBox}>
                  <Text style={styles.messageText}>{error}</Text>
                  <Pressable
                    style={styles.retryButton}
                    onPress={() => setRetryKey((key) => key + 1)}
                  >
                    <Text style={styles.retryText}>Reintentar</Text>
                  </Pressable>
                </View>
              ) : null}
            </View>
          }
          renderItem={({ item }) => {
            if (item.kind === 'header') {
              return <Text style={styles.sectionTitle}>{item.title}</Text>;
            }

            const album = item.album;
            const year = yearOf(album);

            return (
              <Pressable
                onPress={() => setOpenAlbum(album)}
                style={({ pressed }) => [
                  styles.row,
                  pressed && styles.rowPressed,
                ]}
                accessibilityRole="button"
                accessibilityLabel={`Abrir el álbum ${album.title}`}
              >
                {album.cover ? (
                  <Image source={{ uri: album.cover }} style={styles.cover} />
                ) : (
                  <View style={[styles.cover, styles.coverFallback]}>
                    <Ionicons
                      name="disc-outline"
                      size={22}
                      color={colors.textMuted}
                    />
                  </View>
                )}

                <View style={styles.rowTexts}>
                  <Text numberOfLines={2} style={styles.albumTitle}>
                    {album.title}
                  </Text>
                  <Text style={styles.albumMeta}>
                    {year ? `${year} · ` : ''}
                    {recordLabel(album.recordType)}
                  </Text>
                </View>

                <Ionicons
                  name="chevron-forward"
                  size={18}
                  color={colors.textMuted}
                />
              </Pressable>
            );
          }}
          ListEmptyComponent={
            !loading && !error ? (
              <Text style={styles.messageText}>
                No hay discografía disponible para este artista.
              </Text>
            ) : null
          }
        />

        <AlbumDetailModal
          album={openAlbum}
          artistName={artist.name}
          onClose={() => setOpenAlbum(null)}
        />
      </View>
  );
}

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: colors.background,
    zIndex: 20,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingBottom: 8,
  },
  headerButton: {
    width: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCenter: {
    flex: 1,
    alignItems: 'center',
  },
  headerEyebrow: {
    color: colors.textSecondary,
    fontSize: 9,
    letterSpacing: 1.4,
    fontWeight: '600',
  },
  headerTitle: {
    color: colors.text,
    fontSize: 12,
    fontWeight: '700',
    marginTop: 2,
  },
  listContent: {
    paddingHorizontal: 18,
  },
  hero: {
    alignItems: 'center',
    paddingTop: 12,
    paddingBottom: 8,
  },
  picture: {
    width: 132,
    height: 132,
    borderRadius: 66,
    backgroundColor: colors.card,
  },
  pictureFallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  name: {
    color: colors.text,
    fontSize: 24,
    fontWeight: '800',
    textAlign: 'center',
    marginTop: 16,
  },
  meta: {
    color: colors.textSecondary,
    fontSize: 13,
    marginTop: 6,
    textAlign: 'center',
  },
  mixButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accent,
    borderRadius: radius.pill,
    paddingHorizontal: 18,
    height: 46,
    marginTop: 16,
    minWidth: 240,
  },
  mixButtonDisabled: {
    opacity: 0.55,
  },
  mixButtonPressed: {
    backgroundColor: colors.accentDark,
  },
  mixButtonText: {
    color: colors.background,
    fontSize: 14,
    fontWeight: '800',
    marginLeft: 8,
  },
  popular: {
    alignSelf: 'stretch',
    marginTop: 8,
    marginHorizontal: -6,
  },
  expandButton: {
    alignSelf: 'flex-start',
    marginLeft: 12,
    marginTop: 4,
    marginBottom: 4,
  },
  expandText: {
    color: colors.textSecondary,
    fontSize: 13,
    fontWeight: '700',
  },
  sortRow: {
    flexDirection: 'row',
    marginTop: 14,
  },
  sortChip: {
    borderRadius: radius.pill,
    backgroundColor: colors.card,
    paddingHorizontal: 14,
    paddingVertical: 7,
    marginHorizontal: 4,
  },
  sortChipActive: {
    backgroundColor: colors.accent,
  },
  sortText: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '700',
  },
  sortTextActive: {
    color: colors.background,
  },
  spinner: {
    marginTop: 22,
  },
  messageBox: {
    alignItems: 'center',
    paddingTop: 18,
  },
  messageText: {
    color: colors.textSecondary,
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
    paddingHorizontal: 12,
  },
  retryButton: {
    marginTop: 14,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.textSecondary,
    paddingHorizontal: 20,
    paddingVertical: 8,
  },
  retryText: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '600',
  },
  sectionTitle: {
    color: colors.text,
    fontSize: 18,
    fontWeight: '700',
    marginTop: 22,
    marginBottom: 8,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    borderRadius: radius.md,
  },
  rowPressed: {
    backgroundColor: colors.card,
  },
  cover: {
    width: 64,
    height: 64,
    borderRadius: radius.sm,
    backgroundColor: colors.card,
  },
  coverFallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowTexts: {
    flex: 1,
    marginHorizontal: 12,
  },
  albumTitle: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '600',
  },
  albumMeta: {
    color: colors.textSecondary,
    fontSize: 12,
    marginTop: 4,
  },
});
