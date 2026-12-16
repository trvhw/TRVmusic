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
import { colors, radius } from '../theme';
import type { Track } from '../types';
import { confirmSelection } from '../utils/feedback';
import { formatTime } from '../utils/format';

interface TrackRowProps {
  track: Track;
  onPress: (track: Track) => void;
  isActive?: boolean;
  isPlaying?: boolean;
  isLoading?: boolean;
  isDownloaded?: boolean;
  isFavorite?: boolean;
  rank?: number;
}

export function TrackRow({
  track,
  onPress,
  isActive = false,
  isPlaying = false,
  isLoading = false,
  isDownloaded = false,
  isFavorite = false,
  rank,
}: TrackRowProps) {
  const { openAddToPlaylist } = usePlayback();

  return (
    <Pressable
      onPress={() => onPress(track)}
      onLongPress={() => {
        confirmSelection();
        openAddToPlaylist(track);
      }}
      delayLongPress={350}
      style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
      accessibilityRole="button"
      accessibilityLabel={`${track.title} de ${track.artist}`}
      accessibilityHint="Mantén pulsado para añadir a una lista"
    >
      {rank != null ? (
        <Text style={[styles.rank, isActive && styles.titleActive]}>{rank}</Text>
      ) : null}
      {track.artwork ? (
        <Image source={{ uri: track.artwork }} style={styles.artwork} />
      ) : (
        <View style={[styles.artwork, styles.artworkFallback]}>
          <Ionicons name="musical-note" size={20} color={colors.textMuted} />
        </View>
      )}

      <View style={styles.content}>
        <Text
          numberOfLines={1}
          style={[styles.title, isActive && styles.titleActive]}
        >
          {track.title}
        </Text>
        <View style={styles.metaRow}>
          {isFavorite ? (
            <Ionicons
              name="heart"
              size={11}
              color={colors.accent}
              style={styles.metaIcon}
            />
          ) : null}
          {isDownloaded ? (
            <Ionicons
              name="arrow-down-circle"
              size={12}
              color={colors.accent}
              style={styles.metaIcon}
            />
          ) : null}
          {track.explicit ? (
            <View style={styles.explicitBadge}>
              <Text style={styles.explicitText}>E</Text>
            </View>
          ) : null}
          <Text numberOfLines={1} style={styles.artist}>
            {track.artist}
            {track.album ? ` · ${track.album}` : ''}
          </Text>
        </View>
      </View>

      {isLoading ? (
        <ActivityIndicator size="small" color={colors.accent} />
      ) : isActive ? (
        <View style={styles.trailing}>
          <Ionicons
            name={isPlaying ? 'volume-high' : 'pause'}
            size={18}
            color={colors.accent}
          />
        </View>
      ) : (
        <View style={styles.trailing}>
          <Text style={styles.duration}>{formatTime(track.duration)}</Text>
        </View>
      )}

      <Pressable
        onPress={(event) => {
          event.stopPropagation();
          openAddToPlaylist(track);
        }}
        hitSlop={8}
        style={styles.moreButton}
        accessibilityRole="button"
        accessibilityLabel={`Añadir ${track.title} a una lista`}
      >
        <Ionicons
          name="ellipsis-vertical"
          size={18}
          color={colors.textSecondary}
        />
      </Pressable>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: radius.md,
  },
  rowPressed: {
    backgroundColor: colors.card,
  },
  rank: {
    width: 24,
    marginRight: 4,
    color: colors.textSecondary,
    fontSize: 15,
    fontWeight: '700',
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  artwork: {
    width: 52,
    height: 52,
    borderRadius: radius.sm,
    backgroundColor: colors.card,
  },
  artworkFallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    flex: 1,
    marginLeft: 12,
    marginRight: 12,
  },
  title: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '600',
  },
  titleActive: {
    color: colors.accent,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
  },
  metaIcon: {
    marginRight: 4,
  },
  explicitBadge: {
    width: 14,
    height: 14,
    borderRadius: 2,
    borderWidth: 1,
    borderColor: colors.textMuted,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 5,
  },
  explicitText: {
    color: colors.textSecondary,
    fontSize: 9,
    fontWeight: '700',
  },
  artist: {
    color: colors.textSecondary,
    fontSize: 13,
    flex: 1,
  },
  trailing: {
    minWidth: 36,
    alignItems: 'flex-end',
  },
  duration: {
    color: colors.textMuted,
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
  moreButton: {
    width: 28,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 2,
  },
});
