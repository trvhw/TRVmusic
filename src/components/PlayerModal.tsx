import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { usePlayback } from '../player/PlaybackProvider';
import { colors, radius } from '../theme';
import { formatTime } from '../utils/format';
import { AudioNormSelector } from './AudioNormSelector';
import { GestureLockScreen } from './GestureLockScreen';
import { ProgressBar } from './ProgressBar';

interface PlayerModalProps {
  visible: boolean;
  onClose: () => void;
}

export function PlayerModal({ visible, onClose }: PlayerModalProps) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [gestureLock, setGestureLock] = useState(false);
  const {
    currentTrack,
    isPlaying,
    isBuffering,
    loadingTrackId,
    position,
    duration,
    buffered,
    queue,
    queueIndex,
    queueTitle,
    favoriteIds,
    downloads,
    downloadingProgress,
    toggleFavorite,
    downloadTrack,
    removeDownloaded,
    openAddToPlaylist,
    togglePlayPause,
    next,
    previous,
    seekTo,
    audioNormMode,
    setAudioNormMode,
  } = usePlayback();

  if (!currentTrack) {
    return null;
  }

  const artworkSize = Math.min(width - 72, 380);
  const isFavorite = favoriteIds.has(currentTrack.id);
  const download = downloads.find((entry) => entry.id === currentTrack.id);
  const downloadProgress = downloadingProgress[currentTrack.id];
  const isDownloading = downloadProgress != null;
  const isLoading = loadingTrackId === currentTrack.id;

  const handleDownloadPress = () => {
    if (download) {
      Alert.alert(
        'Eliminar descarga',
        `¿Quieres eliminar "${currentTrack.title}" de las descargas offline?`,
        [
          { text: 'Cancelar', style: 'cancel' },
          {
            text: 'Eliminar',
            style: 'destructive',
            onPress: () => void removeDownloaded(currentTrack),
          },
        ]
      );
      return;
    }

    void downloadTrack(currentTrack);
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.container}>
        <LinearGradient
          colors={[colors.elevated, colors.background]}
          locations={[0, 0.55]}
          style={StyleSheet.absoluteFill}
        />

        <ScrollView
          contentContainerStyle={[
            styles.scrollContent,
            { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 24 },
          ]}
          showsVerticalScrollIndicator={false}
          bounces={false}
        >
          <View style={styles.header}>
            <Pressable
              onPress={onClose}
              hitSlop={12}
              style={styles.headerButton}
              accessibilityRole="button"
              accessibilityLabel="Cerrar reproductor"
            >
              <Ionicons name="chevron-down" size={26} color={colors.text} />
            </Pressable>

            <View style={styles.headerCenter}>
              <Text style={styles.headerEyebrow}>REPRODUCIENDO DESDE</Text>
              <Text style={styles.headerTitle} numberOfLines={1}>
                {queueTitle ?? (download ? 'Descargas offline' : 'TRVmusic')}
              </Text>
            </View>

            <Pressable
              onPress={() => setGestureLock(true)}
              hitSlop={12}
              style={styles.headerButton}
              accessibilityRole="button"
              accessibilityLabel="Abrir controles por gestos"
            >
              <Ionicons name="lock-closed" size={20} color={colors.text} />
            </Pressable>
          </View>

          <View style={styles.artworkWrapper}>
            {currentTrack.artwork ? (
              <Image
                source={{ uri: currentTrack.artwork }}
                style={[
                  styles.artwork,
                  { width: artworkSize, height: artworkSize },
                ]}
              />
            ) : (
              <LinearGradient
                colors={[colors.card, colors.elevated]}
                style={[
                  styles.artwork,
                  styles.artworkFallback,
                  { width: artworkSize, height: artworkSize },
                ]}
              >
                <Ionicons name="musical-notes" size={64} color={colors.textMuted} />
              </LinearGradient>
            )}
          </View>

          <View style={styles.infoRow}>
            <View style={styles.infoTexts}>
              <Text numberOfLines={2} style={styles.title}>
                {currentTrack.title}
              </Text>
              <Text numberOfLines={1} style={styles.artist}>
                {currentTrack.artist}
              </Text>
            </View>

            <Pressable
              onPress={() => toggleFavorite(currentTrack)}
              hitSlop={10}
              style={styles.iconButton}
              accessibilityRole="button"
              accessibilityLabel={
                isFavorite ? 'Quitar de favoritos' : 'Guardar en tu biblioteca'
              }
            >
              <Ionicons
                name={isFavorite ? 'heart' : 'heart-outline'}
                size={26}
                color={isFavorite ? colors.accent : colors.text}
              />
            </Pressable>

            <Pressable
              onPress={() => openAddToPlaylist(currentTrack)}
              hitSlop={10}
              style={styles.iconButton}
              accessibilityRole="button"
              accessibilityLabel="Añadir a una lista"
            >
              <Ionicons name="albums-outline" size={24} color={colors.text} />
            </Pressable>

            <Pressable
              onPress={handleDownloadPress}
              hitSlop={10}
              style={styles.iconButton}
              accessibilityRole="button"
              accessibilityLabel={
                download ? 'Eliminar descarga' : 'Descargar para escuchar offline'
              }
            >
              {isDownloading ? (
                <View style={styles.downloadProgress}>
                  <ActivityIndicator size="small" color={colors.accent} />
                  <Text style={styles.downloadProgressText}>
                    {Math.round((downloadProgress ?? 0) * 100)}%
                  </Text>
                </View>
              ) : (
                <Ionicons
                  name={
                    download
                      ? 'checkmark-circle'
                      : 'arrow-down-circle-outline'
                  }
                  size={26}
                  color={download ? colors.accent : colors.text}
                />
              )}
            </Pressable>
          </View>

          <View style={styles.progressSection}>
            <ProgressBar
              position={position}
              duration={duration}
              buffered={buffered}
              onSeek={(seconds) => void seekTo(seconds)}
            />
            <View style={styles.timeRow}>
              <Text style={styles.time}>{formatTime(position)}</Text>
              <Text style={styles.time}>{formatTime(duration)}</Text>
            </View>
          </View>

          <View style={styles.controls}>
            <Pressable
              onPress={() => void previous()}
              hitSlop={12}
              style={styles.sideControl}
              accessibilityRole="button"
              accessibilityLabel="Canción anterior"
            >
              <Ionicons name="play-skip-back" size={30} color={colors.text} />
            </Pressable>

            <Pressable
              onPress={() => void togglePlayPause()}
              style={styles.playButton}
              accessibilityRole="button"
              accessibilityLabel={isPlaying ? 'Pausar' : 'Reproducir'}
            >
              {isLoading || isBuffering ? (
                <ActivityIndicator color="#000000" />
              ) : (
                <Ionicons
                  name={isPlaying ? 'pause' : 'play'}
                  size={32}
                  color="#000000"
                  style={isPlaying ? undefined : styles.playOffset}
                />
              )}
            </Pressable>

            <Pressable
              onPress={() => void next()}
              hitSlop={12}
              style={styles.sideControl}
              accessibilityRole="button"
              accessibilityLabel="Siguiente canción"
            >
              <Ionicons name="play-skip-forward" size={30} color={colors.text} />
            </Pressable>
          </View>

          <AudioNormSelector
            compact
            mode={audioNormMode}
            onChange={setAudioNormMode}
          />

          <View style={styles.footer}>
            <Ionicons name="phone-portrait-outline" size={13} color={colors.textMuted} />
            <Text style={styles.footerText}>
              {download ? 'Reproduciendo desde el dispositivo' : 'Reproduciendo en streaming'}
            </Text>
            {queue.length > 1 ? (
              <Text style={styles.footerQueue}>
                {queueIndex + 1} de {queue.length}
              </Text>
            ) : null}
          </View>
        </ScrollView>
        {gestureLock ? (
          <GestureLockScreen visible onClose={() => setGestureLock(false)} />
        ) : null}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 24,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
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
  artworkWrapper: {
    alignItems: 'center',
    marginTop: 28,
  },
  artwork: {
    borderRadius: radius.md,
    backgroundColor: colors.card,
    shadowColor: '#000',
    shadowOpacity: 0.5,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 12 },
    elevation: 12,
  },
  artworkFallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 32,
  },
  infoTexts: {
    flex: 1,
    marginRight: 12,
  },
  title: {
    color: colors.text,
    fontSize: 22,
    fontWeight: '700',
  },
  artist: {
    color: colors.textSecondary,
    fontSize: 14,
    marginTop: 4,
  },
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  downloadProgress: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  downloadProgressText: {
    color: colors.accent,
    fontSize: 9,
    fontWeight: '700',
    position: 'absolute',
  },
  progressSection: {
    marginTop: 20,
  },
  timeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: -2,
  },
  time: {
    color: colors.textMuted,
    fontSize: 11,
    fontVariant: ['tabular-nums'],
  },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 22,
  },
  sideControl: {
    width: 64,
    height: 64,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playButton: {
    width: 72,
    height: 72,
    borderRadius: radius.pill,
    backgroundColor: colors.text,
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: 18,
  },
  playOffset: {
    marginLeft: 4,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 30,
  },
  footerText: {
    color: colors.textMuted,
    fontSize: 11,
    marginLeft: 6,
  },
  footerQueue: {
    color: colors.textMuted,
    fontSize: 11,
    marginLeft: 10,
  },
});
