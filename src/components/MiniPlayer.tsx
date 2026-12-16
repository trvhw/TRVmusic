import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { usePlayback } from '../player/PlaybackProvider';
import { colors, layout, radius } from '../theme';

interface MiniPlayerProps {
  onExpand: () => void;
}

export function MiniPlayer({ onExpand }: MiniPlayerProps) {
  const {
    currentTrack,
    isPlaying,
    isBuffering,
    position,
    duration,
    togglePlayPause,
  } = usePlayback();

  if (!currentTrack) {
    return null;
  }

  const progress = duration > 0 ? Math.min(1, Math.max(0, position / duration)) : 0;

  return (
    <Pressable
      onPress={onExpand}
      style={styles.container}
      accessibilityRole="button"
      accessibilityLabel="Abrir reproductor"
    >
      <View style={styles.content}>
        {currentTrack.artwork ? (
          <Image source={{ uri: currentTrack.artwork }} style={styles.artwork} />
        ) : (
          <View style={[styles.artwork, styles.artworkFallback]}>
            <Ionicons name="musical-note" size={18} color={colors.textMuted} />
          </View>
        )}

        <View style={styles.texts}>
          <Text numberOfLines={1} style={styles.title}>
            {currentTrack.title}
          </Text>
          <Text numberOfLines={1} style={styles.artist}>
            {currentTrack.artist}
          </Text>
        </View>

        <Pressable
          onPress={(event) => {
            event.stopPropagation();
            void togglePlayPause();
          }}
          hitSlop={10}
          style={styles.playButton}
          accessibilityRole="button"
          accessibilityLabel={isPlaying ? 'Pausar' : 'Reproducir'}
        >
          {isBuffering ? (
            <ActivityIndicator size="small" color={colors.text} />
          ) : (
            <Ionicons
              name={isPlaying ? 'pause' : 'play'}
              size={20}
              color={colors.text}
              style={isPlaying ? undefined : styles.playIconOffset}
            />
          )}
        </Pressable>
      </View>

      <View style={styles.progressTrack}>
        <View style={[styles.progressFill, { width: `${progress * 100}%` }]} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    marginHorizontal: layout.miniPlayerMargin,
    marginBottom: 6,
    height: layout.miniPlayerHeight,
    borderRadius: radius.md,
    backgroundColor: colors.card,
    overflow: 'hidden',
    justifyContent: 'center',
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingBottom: 3,
  },
  artwork: {
    width: 44,
    height: 44,
    borderRadius: radius.sm,
    backgroundColor: colors.elevated,
  },
  artworkFallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  texts: {
    flex: 1,
    marginHorizontal: 12,
  },
  title: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '600',
  },
  artist: {
    color: colors.textSecondary,
    fontSize: 12,
    marginTop: 2,
  },
  playButton: {
    width: 38,
    height: 38,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  playIconOffset: {
    marginLeft: 2,
  },
  progressTrack: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
  },
  progressFill: {
    height: '100%',
    backgroundColor: colors.accent,
  },
});
