import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { usePlayback } from '../player/PlaybackProvider';
import { colors, radius } from '../theme';
import type { PlayMode, Track } from '../types';
import { confirmSelection } from '../utils/feedback';
import { formatTime } from '../utils/format';
import { PlaylistNameModal } from './PlaylistNameModal';
import { PlaylistTrackPicker } from './PlaylistTrackPicker';

interface PlaylistDetailModalProps {
  playlistId: string | null;
  onClose: () => void;
}

export function PlaylistDetailModal({
  playlistId,
  onClose,
}: PlaylistDetailModalProps) {
  const insets = useSafeAreaInsets();
  const {
    playlists,
    playlistTracks,
    playPlaylist,
    playTrack,
    renamePlaylist,
    deletePlaylist,
    removeTrackFromPlaylist,
    currentTrack,
    isPlaying,
    loadingTrackId,
    openAddToPlaylist,
  } = usePlayback();

  const [renaming, setRenaming] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);

  const playlist = playlistId
    ? playlists.find((item) => item.id === playlistId)
    : undefined;
  const tracks = playlistId ? playlistTracks[playlistId] ?? [] : [];

  const cover = tracks.find((track) => track.artwork)?.artwork;
  const totalSeconds = tracks.reduce((sum, track) => sum + track.duration, 0);

  const handlePlay = (mode: PlayMode) => {
    if (!playlistId || tracks.length === 0) {
      Alert.alert(
        'Lista vacía',
        'Añade canciones a esta lista antes de reproducirla.'
      );
      return;
    }

    void playPlaylist(playlistId, mode);
    onClose();
  };

  const handleOptions = () => {
    if (!playlist) {
      return;
    }

    Alert.alert(playlist.name, '¿Qué quieres hacer con esta lista?', [
      { text: 'Renombrar', onPress: () => setRenaming(true) },
      {
        text: 'Eliminar lista',
        style: 'destructive',
        onPress: () => {
          Alert.alert(
            'Eliminar lista',
            `Se borrará "${playlist.name}" y su contenido. Las canciones seguirán en tu biblioteca.`,
            [
              { text: 'Cancelar', style: 'cancel' },
              {
                text: 'Eliminar',
                style: 'destructive',
                onPress: () => {
                  deletePlaylist(playlist.id);
                  onClose();
                },
              },
            ]
          );
        },
      },
      { text: 'Cancelar', style: 'cancel' },
    ]);
  };

  const handleRemove = (track: Track) => {
    if (!playlistId) {
      return;
    }

    Alert.alert(
      'Quitar de la lista',
      `¿Quitar "${track.title}" de "${playlist?.name ?? 'la lista'}"?`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Quitar',
          style: 'destructive',
          onPress: () => removeTrackFromPlaylist(playlistId, track.id),
        },
      ]
    );
  };

  return (
    <Modal
      visible={playlistId != null}
      animationType="slide"
      presentationStyle="fullScreen"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.container}>
        <LinearGradient
          colors={[colors.elevated, colors.background]}
          locations={[0, 0.6]}
          style={StyleSheet.absoluteFill}
        />

        <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
          <Pressable
            onPress={onClose}
            hitSlop={12}
            style={styles.headerButton}
            accessibilityRole="button"
            accessibilityLabel="Volver"
          >
            <Ionicons name="chevron-down" size={26} color={colors.text} />
          </Pressable>

          <View style={styles.headerCenter}>
            <Text style={styles.headerEyebrow}>LISTA</Text>
            <Text style={styles.headerTitle} numberOfLines={1}>
              {playlist?.name ?? 'Lista'}
            </Text>
          </View>

          <Pressable
            onPress={handleOptions}
            hitSlop={12}
            style={styles.headerButton}
            accessibilityRole="button"
            accessibilityLabel="Opciones de la lista"
          >
            <Ionicons
              name="ellipsis-horizontal"
              size={22}
              color={colors.textSecondary}
            />
          </Pressable>
        </View>

        <FlatList
          data={tracks}
          keyExtractor={(item) => `playlist-${playlistId}-${item.id}`}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: insets.bottom + 40 },
          ]}
          ListHeaderComponent={
            <View>
              <View style={styles.hero}>
                {cover ? (
                  <Image source={{ uri: cover }} style={styles.cover} />
                ) : (
                  <LinearGradient
                    colors={[colors.card, colors.elevated]}
                    style={[styles.cover, styles.coverFallback]}
                  >
                    <Ionicons
                      name="musical-notes"
                      size={54}
                      color={colors.textMuted}
                    />
                  </LinearGradient>
                )}

                <View style={styles.heroTexts}>
                  <Text style={styles.heroTitle} numberOfLines={2}>
                    {playlist?.name ?? 'Lista'}
                  </Text>
                  <Text style={styles.heroMeta}>
                    {tracks.length} {tracks.length === 1 ? 'canción' : 'canciones'}
                    {totalSeconds > 0 ? ` · ${formatTime(totalSeconds)}` : ''}
                  </Text>
                </View>
              </View>

              <View style={styles.actions}>
                <Pressable
                  onPress={() => handlePlay('sequential')}
                  style={({ pressed }) => [
                    styles.playButton,
                    pressed && styles.buttonPressed,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="Reproducir la lista en orden"
                >
                  <Ionicons name="play" size={18} color={colors.background} />
                  <Text style={styles.playText}>Reproducir</Text>
                </Pressable>

                <Pressable
                  onPress={() => handlePlay('shuffle')}
                  style={({ pressed }) => [
                    styles.shuffleButton,
                    pressed && styles.buttonPressed,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="Reproducir la lista en orden aleatorio"
                >
                  <Ionicons name="shuffle" size={18} color={colors.text} />
                  <Text style={styles.shuffleText}>Aleatorio</Text>
                </Pressable>

                <Pressable
                  onPress={() => setPickerOpen(true)}
                  style={({ pressed }) => [
                    styles.addButton,
                    pressed && styles.buttonPressed,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="Añadir canciones a la lista"
                >
                  <Ionicons name="add" size={22} color={colors.text} />
                </Pressable>
              </View>

              {tracks.length > 0 ? (
                <Text style={styles.sectionTitle}>Canciones</Text>
              ) : null}
            </View>
          }
          renderItem={({ item }) => {
            const isActive = currentTrack?.id === item.id;

            return (
              <Pressable
                onPress={() => void playTrack(item, tracks)}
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
                {item.artwork ? (
                  <Image source={{ uri: item.artwork }} style={styles.artwork} />
                ) : (
                  <View style={[styles.artwork, styles.artworkFallback]}>
                    <Ionicons
                      name="musical-note"
                      size={18}
                      color={colors.textMuted}
                    />
                  </View>
                )}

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
                ) : isActive && isPlaying ? (
                  <Ionicons
                    name="volume-high"
                    size={17}
                    color={colors.accent}
                    style={styles.activeIcon}
                  />
                ) : (
                  <Text style={styles.duration}>{formatTime(item.duration)}</Text>
                )}

                <Pressable
                  onPress={(event) => {
                    event.stopPropagation();
                    openAddToPlaylist(item);
                  }}
                  hitSlop={8}
                  style={styles.removeButton}
                  accessibilityRole="button"
                  accessibilityLabel={`Añadir ${item.title} a una lista`}
                >
                  <Ionicons
                    name="ellipsis-vertical"
                    size={18}
                    color={colors.textSecondary}
                  />
                </Pressable>

                <Pressable
                  onPress={(event) => {
                    event.stopPropagation();
                    handleRemove(item);
                  }}
                  hitSlop={10}
                  style={styles.removeButton}
                  accessibilityRole="button"
                  accessibilityLabel={`Quitar ${item.title} de la lista`}
                >
                  <Ionicons
                    name="remove-circle-outline"
                    size={21}
                    color={colors.textMuted}
                  />
                </Pressable>
              </Pressable>
            );
          }}
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Ionicons
                name="albums-outline"
                size={30}
                color={colors.textMuted}
              />
              <Text style={styles.emptyTitle}>Esta lista está vacía</Text>
              <Text style={styles.emptyText}>
                Pulsa el botón + para buscar canciones, o mantén pulsada
                cualquier canción y elige «Añadir a lista».
              </Text>
            </View>
          }
        />
      </View>

      {playlistId ? (
        <PlaylistTrackPicker
          visible={pickerOpen}
          playlistId={playlistId}
          onClose={() => setPickerOpen(false)}
        />
      ) : null}

      <PlaylistNameModal
        visible={renaming}
        title="Renombrar lista"
        submitLabel="Guardar"
        initialValue={playlist?.name ?? ''}
        onSubmit={(name) => {
          if (playlistId) {
            renamePlaylist(playlistId, name);
          }
        }}
        onClose={() => setRenaming(false)}
      />
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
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
    marginTop: 18,
  },
  cover: {
    width: 96,
    height: 96,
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
    fontSize: 21,
    fontWeight: '700',
  },
  heroMeta: {
    color: colors.textSecondary,
    fontSize: 12,
    marginTop: 6,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 20,
  },
  playButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.accent,
    borderRadius: radius.pill,
    paddingHorizontal: 18,
    height: 42,
  },
  playText: {
    color: colors.background,
    fontSize: 13,
    fontWeight: '700',
    marginLeft: 6,
  },
  shuffleButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.card,
    borderRadius: radius.pill,
    paddingHorizontal: 16,
    height: 42,
    marginLeft: 10,
  },
  shuffleText: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '700',
    marginLeft: 6,
  },
  addButton: {
    width: 42,
    height: 42,
    borderRadius: radius.pill,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 10,
  },
  buttonPressed: {
    opacity: 0.75,
  },
  sectionTitle: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '700',
    marginTop: 24,
    marginBottom: 6,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 4,
    borderRadius: radius.md,
  },
  rowPressed: {
    backgroundColor: colors.card,
  },
  artwork: {
    width: 46,
    height: 46,
    borderRadius: radius.sm,
    backgroundColor: colors.card,
  },
  artworkFallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowTexts: {
    flex: 1,
    marginHorizontal: 12,
  },
  rowTitle: {
    color: colors.text,
    fontSize: 14,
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
  activeIcon: {
    marginRight: 4,
  },
  duration: {
    color: colors.textMuted,
    fontSize: 11,
    fontVariant: ['tabular-nums'],
    marginRight: 4,
  },
  removeButton: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyBox: {
    alignItems: 'center',
    paddingTop: 40,
    paddingHorizontal: 24,
  },
  emptyTitle: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '700',
    marginTop: 12,
  },
  emptyText: {
    color: colors.textSecondary,
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
    marginTop: 8,
  },
});
