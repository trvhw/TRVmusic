import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useMemo, useState } from 'react';
import {
  FlatList,
  Image,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PlaylistDetailModal } from '../components/PlaylistDetailModal';
import { PlaylistNameModal } from '../components/PlaylistNameModal';
import { TrackRow } from '../components/TrackRow';
import { usePlayback } from '../player/PlaybackProvider';
import { colors, layout, radius } from '../theme';
import type { Playlist, Track } from '../types';

type LibraryTab = 'favorites' | 'playlists' | 'downloads';

export function LibraryScreen() {
  const insets = useSafeAreaInsets();
  const {
    favorites,
    downloads,
    playlists,
    playlistTracks,
    playTrack,
    currentTrack,
    isPlaying,
    loadingTrackId,
    favoriteIds,
    createPlaylist,
    normalizeVolume,
    setNormalizeVolume,
  } = usePlayback();

  const [tab, setTab] = useState<LibraryTab>('favorites');
  const [creating, setCreating] = useState(false);
  const [openPlaylistId, setOpenPlaylistId] = useState<string | null>(null);

  const downloadedIds = useMemo(
    () => new Set(downloads.map((entry) => entry.id)),
    [downloads]
  );

  const list: Track[] = tab === 'favorites' ? favorites : downloads;

  return (
    <View style={styles.container}>
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <Text style={styles.title}>Tu Biblioteca</Text>
        <Text style={styles.subtitle}>
          {favorites.length}{' '}
          {favorites.length === 1 ? 'favorito' : 'favoritos'} ·{' '}
          {playlists.length} {playlists.length === 1 ? 'lista' : 'listas'} ·{' '}
          {downloads.length}{' '}
          {downloads.length === 1 ? 'descarga' : 'descargas'}
        </Text>

        <View style={styles.normalizeRow}>
          <View style={styles.normalizeTexts}>
            <Text style={styles.normalizeTitle}>Normalizar volumen</Text>
            <Text style={styles.normalizeHint}>
              Iguala el nivel entre canciones, sin subirlas hasta distorsionar
            </Text>
          </View>
          <Switch
            value={normalizeVolume}
            onValueChange={setNormalizeVolume}
            trackColor={{ false: colors.border, true: colors.accentDark }}
            thumbColor={normalizeVolume ? colors.accent : '#f4f4f4'}
            accessibilityLabel="Normalizar volumen"
          />
        </View>

        <View style={styles.segments}>
          <Pressable
            onPress={() => setTab('favorites')}
            style={[
              styles.segment,
              tab === 'favorites' && styles.segmentActive,
            ]}
          >
            <Ionicons
              name={tab === 'favorites' ? 'heart' : 'heart-outline'}
              size={15}
              color={
                tab === 'favorites' ? colors.background : colors.textSecondary
              }
            />
            <Text
              style={[
                styles.segmentText,
                tab === 'favorites' && styles.segmentTextActive,
              ]}
            >
              Favoritos
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setTab('playlists')}
            style={[
              styles.segment,
              tab === 'playlists' && styles.segmentActive,
            ]}
          >
            <Ionicons
              name={tab === 'playlists' ? 'albums' : 'albums-outline'}
              size={15}
              color={
                tab === 'playlists' ? colors.background : colors.textSecondary
              }
            />
            <Text
              style={[
                styles.segmentText,
                tab === 'playlists' && styles.segmentTextActive,
              ]}
            >
              Listas
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setTab('downloads')}
            style={[
              styles.segment,
              tab === 'downloads' && styles.segmentActive,
            ]}
          >
            <Ionicons
              name={
                tab === 'downloads'
                  ? 'arrow-down-circle'
                  : 'arrow-down-circle-outline'
              }
              size={15}
              color={
                tab === 'downloads' ? colors.background : colors.textSecondary
              }
            />
            <Text
              style={[
                styles.segmentText,
                tab === 'downloads' && styles.segmentTextActive,
              ]}
            >
              Descargas
            </Text>
          </Pressable>
        </View>
      </View>

      {tab === 'playlists' ? (
        <FlatList
          data={playlists}
          keyExtractor={(item) => `playlist-${item.id}`}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.listContent}
          ListHeaderComponent={
            <Pressable
              onPress={() => setCreating(true)}
              style={({ pressed }) => [
                styles.createRow,
                pressed && styles.createRowPressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel="Crear una lista nueva"
            >
              <View style={styles.createIcon}>
                <Ionicons name="add" size={22} color={colors.accent} />
              </View>
              <View style={styles.playlistTexts}>
                <Text style={styles.createTitle}>Crear lista</Text>
                <Text style={styles.playlistMeta}>
                  Agrupa tus canciones y escúchalas en orden o aleatorio
                </Text>
              </View>
              <Ionicons
                name="chevron-forward"
                size={18}
                color={colors.textMuted}
              />
            </Pressable>
          }
          renderItem={({ item }) => (
            <PlaylistCard
              playlist={item}
              cover={
                (playlistTracks[item.id] ?? []).find((track) => track.artwork)
                  ?.artwork
              }
              onPress={() => setOpenPlaylistId(item.id)}
            />
          )}
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <View style={styles.emptyIcon}>
                <Ionicons
                  name="albums-outline"
                  size={34}
                  color={colors.textMuted}
                />
              </View>
              <Text style={styles.emptyTitle}>Aún no tienes listas</Text>
              <Text style={styles.emptyText}>
                Crea una lista con el botón de arriba y añade canciones desde
                cualquier canción (mantén pulsada) o desde el reproductor.
              </Text>
            </View>
          }
          ListFooterComponent={<View style={{ height: 24 }} />}
        />
      ) : (
        <FlatList
          data={list}
          keyExtractor={(item) => `${tab}-${item.id}`}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.listContent}
          renderItem={({ item }) => (
            <TrackRow
              track={item}
              onPress={(track) => void playTrack(track, list)}
              isActive={currentTrack?.id === item.id}
              isPlaying={isPlaying}
              isLoading={loadingTrackId === item.id}
              isFavorite={favoriteIds.has(item.id)}
              isDownloaded={downloadedIds.has(item.id)}
            />
          )}
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <View style={styles.emptyIcon}>
                <Ionicons
                  name={
                    tab === 'favorites'
                      ? 'heart-outline'
                      : 'cloud-download-outline'
                  }
                  size={34}
                  color={colors.textMuted}
                />
              </View>
              <Text style={styles.emptyTitle}>
                {tab === 'favorites'
                  ? 'Aún no tienes favoritos'
                  : 'No hay descargas offline'}
              </Text>
              <Text style={styles.emptyText}>
                {tab === 'favorites'
                  ? 'Toca el corazón en el reproductor para guardar canciones aquí.'
                  : 'Abre una canción y pulsa el botón de descarga para escucharla sin conexión.'}
              </Text>
            </View>
          }
          ListFooterComponent={<View style={{ height: 24 }} />}
        />
      )}

      <PlaylistNameModal
        visible={creating}
        title="Nueva lista"
        submitLabel="Crear"
        placeholder="P. ej. Favoritas de siempre"
        onSubmit={(name) => {
          const playlist = createPlaylist(name);
          setOpenPlaylistId(playlist.id);
        }}
        onClose={() => setCreating(false)}
      />

      <PlaylistDetailModal
        playlistId={openPlaylistId}
        onClose={() => setOpenPlaylistId(null)}
      />
    </View>
  );
}

interface PlaylistCardProps {
  playlist: Playlist;
  cover?: string;
  onPress: () => void;
}

function PlaylistCard({ playlist, cover, onPress }: PlaylistCardProps) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.playlistRow, pressed && styles.rowPressed]}
      accessibilityRole="button"
      accessibilityLabel={`Abrir la lista ${playlist.name}`}
    >
      {cover ? (
        <Image source={{ uri: cover }} style={styles.playlistCover} />
      ) : (
        <LinearGradient
          colors={[colors.card, colors.elevated]}
          style={[styles.playlistCover, styles.playlistCoverFallback]}
        >
          <Ionicons name="musical-notes" size={22} color={colors.textMuted} />
        </LinearGradient>
      )}

      <View style={styles.playlistTexts}>
        <Text numberOfLines={1} style={styles.playlistName}>
          {playlist.name}
        </Text>
        <Text style={styles.playlistMeta}>
          {playlist.trackCount}{' '}
          {playlist.trackCount === 1 ? 'canción' : 'canciones'}
        </Text>
      </View>

      <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    paddingHorizontal: layout.screenPadding,
    paddingBottom: 8,
  },
  title: {
    color: colors.text,
    fontSize: 26,
    fontWeight: '700',
  },
  subtitle: {
    color: colors.textSecondary,
    fontSize: 13,
    marginTop: 6,
  },
  normalizeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.card,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginTop: 14,
  },
  normalizeTexts: {
    flex: 1,
    marginRight: 12,
  },
  normalizeTitle: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '700',
  },
  normalizeHint: {
    color: colors.textSecondary,
    fontSize: 12,
    lineHeight: 16,
    marginTop: 3,
  },
  segments: {
    flexDirection: 'row',
    marginTop: 16,
  },
  segment: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.card,
    borderRadius: radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginRight: 8,
  },
  segmentActive: {
    backgroundColor: colors.accent,
  },
  segmentText: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
    marginLeft: 5,
  },
  segmentTextActive: {
    color: colors.background,
  },
  listContent: {
    paddingHorizontal: layout.screenPadding - 12,
    paddingTop: 8,
  },
  createRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginBottom: 6,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderStyle: 'dashed',
  },
  createRowPressed: {
    backgroundColor: colors.card,
  },
  createIcon: {
    width: 46,
    height: 46,
    borderRadius: radius.sm,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  createTitle: {
    color: colors.accent,
    fontSize: 15,
    fontWeight: '700',
  },
  playlistRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: radius.md,
  },
  rowPressed: {
    backgroundColor: colors.card,
  },
  playlistCover: {
    width: 52,
    height: 52,
    borderRadius: radius.sm,
    backgroundColor: colors.card,
  },
  playlistCoverFallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  playlistTexts: {
    flex: 1,
    marginHorizontal: 12,
  },
  playlistName: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '600',
  },
  playlistMeta: {
    color: colors.textSecondary,
    fontSize: 12,
    marginTop: 3,
  },
  emptyBox: {
    alignItems: 'center',
    paddingHorizontal: 32,
    paddingTop: 56,
  },
  emptyIcon: {
    width: 76,
    height: 76,
    borderRadius: radius.pill,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
  },
  emptyTitle: {
    color: colors.text,
    fontSize: 17,
    fontWeight: '700',
    textAlign: 'center',
  },
  emptyText: {
    color: colors.textSecondary,
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
    marginTop: 8,
  },
});
