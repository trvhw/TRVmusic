import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect, useState } from 'react';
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

import { getAlbum } from '../api/deezer';
import { usePlayback } from '../player/PlaybackProvider';
import { colors, radius } from '../theme';
import type { AlbumSummary, Track } from '../types';
import { errorMessage, formatTime } from '../utils/format';
import { confirmSelection } from '../utils/feedback';

interface AlbumDetailModalProps {
  album: AlbumSummary | null;
  artistName: string;
  onClose: () => void;
}

export function AlbumDetailModal({
  album,
  artistName,
  onClose,
}: AlbumDetailModalProps) {
  const insets = useSafeAreaInsets();
  const {
    playTrack,
    currentTrack,
    isPlaying,
    loadingTrackId,
    openAddToPlaylist,
  } = usePlayback();

  const [tracks, setTracks] = useState<Track[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);

  const albumId = album?.id ?? null;

  useEffect(() => {
    if (!album) {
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
  }, [album, onClose]);

  useEffect(() => {
    if (!albumId) {
      setTracks([]);
      setError(null);
      setLoading(false);
      return;
    }

    let active = true;
    setLoading(true);
    setError(null);
    setTracks([]);

    getAlbum(albumId)
      .then((details) => {
        if (active) {
          setTracks(details.tracks);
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

    return () => {
      active = false;
    };
  }, [albumId, retryKey]);

  const year = album?.releaseDate.slice(0, 4) ?? '';
  const totalSeconds = tracks.reduce((sum, track) => sum + track.duration, 0);

  const play = (track: Track) => {
    if (!album || tracks.length === 0) {
      return;
    }

    void playTrack(track, tracks, album.title);
  };

  if (!album) {
    return null;
  }

  return (
      <View style={styles.container}>
        <LinearGradient
          colors={[colors.elevated, colors.background]}
          locations={[0, 0.55]}
          style={StyleSheet.absoluteFill}
        />

        <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
          <Pressable
            onPress={onClose}
            hitSlop={12}
            style={styles.headerButton}
            accessibilityRole="button"
            accessibilityLabel="Volver a la discografía"
          >
            <Ionicons name="chevron-down" size={26} color={colors.text} />
          </Pressable>

          <View style={styles.headerCenter}>
            <Text style={styles.headerEyebrow}>ÁLBUM</Text>
            <Text style={styles.headerTitle} numberOfLines={1}>
              {album?.title ?? 'Álbum'}
            </Text>
          </View>

          <View style={styles.headerButton} />
        </View>

        <FlatList
          data={error ? [] : tracks}
          keyExtractor={(item) => `album-track-${item.id}`}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: 36 },
          ]}
          ListHeaderComponent={
            <View>
              <View style={styles.hero}>
                {album?.cover ? (
                  <Image source={{ uri: album.cover }} style={styles.cover} />
                ) : (
                  <View style={[styles.cover, styles.coverFallback]}>
                    <Ionicons
                      name="disc-outline"
                      size={42}
                      color={colors.textMuted}
                    />
                  </View>
                )}

                <View style={styles.heroTexts}>
                  <Text style={styles.heroTitle} numberOfLines={3}>
                    {album?.title ?? 'Álbum'}
                  </Text>
                  <Text style={styles.heroArtist} numberOfLines={1}>
                    {artistName}
                  </Text>
                  <Text style={styles.heroMeta}>
                    {year ? `${year} · ` : ''}
                    {loading
                      ? 'Cargando canciones…'
                      : `${tracks.length} ${tracks.length === 1 ? 'canción' : 'canciones'}`}
                    {totalSeconds > 0 ? ` · ${formatTime(totalSeconds)}` : ''}
                  </Text>
                </View>
              </View>

              {tracks.length > 0 ? (
                <Pressable
                  onPress={() => play(tracks[0])}
                  style={({ pressed }) => [
                    styles.playButton,
                    pressed && styles.playButtonPressed,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="Reproducir el álbum desde el principio"
                >
                  <Ionicons name="play" size={18} color={colors.background} />
                  <Text style={styles.playText}>Reproducir</Text>
                </Pressable>
              ) : null}

              {loading ? (
                <View style={styles.messageBox}>
                  <ActivityIndicator color={colors.accent} />
                </View>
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
          renderItem={({ item, index }) => {
            const isActive = currentTrack?.id === item.id;

            return (
              <Pressable
                onPress={() => play(item)}
                onLongPress={() => {
                  confirmSelection();
                  openAddToPlaylist(item);
                }}
                delayLongPress={350}
                style={({ pressed }) => [
                  styles.row,
                  pressed && styles.rowPressed,
                ]}
                accessibilityRole="button"
                accessibilityLabel={`${item.title} de ${item.artist}`}
                accessibilityHint="Mantén pulsado para añadir a una lista"
              >
                <Text style={[styles.index, isActive && styles.indexActive]}>
                  {isActive && isPlaying ? '' : index + 1}
                </Text>
                {isActive && isPlaying ? (
                  <Ionicons
                    name="volume-high"
                    size={14}
                    color={colors.accent}
                    style={styles.playingIcon}
                  />
                ) : null}

                <View style={styles.rowTexts}>
                  <Text
                    numberOfLines={1}
                    style={[styles.rowTitle, isActive && styles.rowTitleActive]}
                  >
                    {item.title}
                  </Text>
                  <Text numberOfLines={1} style={styles.rowArtist}>
                    {item.artist}
                  </Text>
                </View>

                {loadingTrackId === item.id ? (
                  <ActivityIndicator size="small" color={colors.accent} />
                ) : (
                  <Text style={styles.duration}>{formatTime(item.duration)}</Text>
                )}

                <Pressable
                  onPress={(event) => {
                    event.stopPropagation();
                    openAddToPlaylist(item);
                  }}
                  hitSlop={8}
                  style={styles.moreButton}
                  accessibilityRole="button"
                  accessibilityLabel={`Añadir ${item.title} a una lista`}
                >
                  <Ionicons
                    name="ellipsis-vertical"
                    size={18}
                    color={colors.textSecondary}
                  />
                </Pressable>
              </Pressable>
            );
          }}
          ListEmptyComponent={
            !loading && !error ? (
              <Text style={styles.messageText}>
                Este álbum no tiene canciones disponibles.
              </Text>
            ) : null
          }
        />
      </View>
  );
}

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: colors.background,
    zIndex: 30,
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
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 16,
  },
  cover: {
    width: 112,
    height: 112,
    borderRadius: radius.md,
    backgroundColor: colors.card,
  },
  coverFallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroTexts: {
    flex: 1,
    marginLeft: 16,
  },
  heroTitle: {
    color: colors.text,
    fontSize: 20,
    fontWeight: '700',
  },
  heroArtist: {
    color: colors.textSecondary,
    fontSize: 14,
    marginTop: 4,
  },
  heroMeta: {
    color: colors.textMuted,
    fontSize: 12,
    marginTop: 6,
  },
  playButton: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.accent,
    borderRadius: radius.pill,
    paddingHorizontal: 18,
    height: 42,
    marginTop: 20,
  },
  playButtonPressed: {
    opacity: 0.75,
  },
  playText: {
    color: colors.background,
    fontSize: 13,
    fontWeight: '700',
    marginLeft: 6,
  },
  messageBox: {
    alignItems: 'center',
    paddingVertical: 28,
  },
  messageText: {
    color: colors.textSecondary,
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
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
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 4,
    borderRadius: radius.md,
  },
  rowPressed: {
    backgroundColor: colors.card,
  },
  index: {
    width: 26,
    color: colors.textMuted,
    fontSize: 13,
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
  },
  indexActive: {
    color: colors.accent,
  },
  playingIcon: {
    position: 'absolute',
    left: 8,
  },
  rowTexts: {
    flex: 1,
    marginLeft: 8,
    marginRight: 12,
  },
  rowTitle: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '600',
  },
  rowTitleActive: {
    color: colors.accent,
  },
  rowArtist: {
    color: colors.textSecondary,
    fontSize: 12,
    marginTop: 3,
  },
  duration: {
    color: colors.textMuted,
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
  moreButton: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 4,
  },
});
