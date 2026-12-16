import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { getTrendingTracks } from '../api/deezer';
import { TrackRow } from '../components/TrackRow';
import { usePlayback } from '../player/PlaybackProvider';
import { colors, gradients, layout, radius } from '../theme';
import type { Track } from '../types';
import { confirmSelection } from '../utils/feedback';
import { errorMessage, greeting } from '../utils/format';

export function HomeScreen() {
  const insets = useSafeAreaInsets();
  const {
    playTrack,
    currentTrack,
    isPlaying,
    loadingTrackId,
    favoriteIds,
    downloads,
    openAddToPlaylist,
  } = usePlayback();

  const [tracks, setTracks] = useState<Track[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const downloadedIds = new Set(downloads.map((entry) => entry.id));

  const load = useCallback(async (showSpinner: boolean) => {
    if (showSpinner) {
      setLoading(true);
    }

    setError(null);

    try {
      const trending = await getTrendingTracks();
      setTracks(trending);
    } catch (loadError) {
      setError(errorMessage(loadError));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load(true);
  }, [load]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    void load(false);
  }, [load]);

  const featured = tracks.slice(0, 6);
  const list = tracks.slice(6);

  return (
    <View style={styles.container}>
      <LinearGradient
        colors={gradients.home}
        style={styles.topGradient}
        pointerEvents="none"
      />

      <FlatList
        data={loading || error ? [] : list}
        keyExtractor={(item) => `trending-${item.id}`}
        contentContainerStyle={[
          styles.listContent,
          { paddingTop: insets.top + 12 },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.accent}
            colors={[colors.accent]}
            progressBackgroundColor={colors.card}
          />
        }
        ListHeaderComponent={
          <View>
            <View style={styles.brandRow}>
              <Image
                source={require('../../assets/splash-icon.png')}
                style={styles.brandLogo}
              />
              <Text style={styles.brandName}>TRVmusic</Text>
            </View>

            <Text style={styles.greeting}>{greeting()}</Text>

            {loading ? (
              <View style={styles.loadingBox}>
                <ActivityIndicator color={colors.accent} />
                <Text style={styles.loadingText}>Cargando tendencias…</Text>
              </View>
            ) : null}

            {error ? (
              <View style={styles.errorBox}>
                <Ionicons
                  name="cloud-offline-outline"
                  size={26}
                  color={colors.textSecondary}
                />
                <Text style={styles.errorText}>{error}</Text>
                <Pressable
                  style={styles.retryButton}
                  onPress={() => void load(true)}
                >
                  <Text style={styles.retryText}>Reintentar</Text>
                </Pressable>
              </View>
            ) : null}

            {featured.length > 0 ? (
              <>
                <Text style={styles.sectionTitle}>Lo más escuchado</Text>
                <FlatList
                  horizontal
                  data={featured}
                  keyExtractor={(item) => `featured-${item.id}`}
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.carousel}
                  renderItem={({ item }) => (
                    <Pressable
                      onPress={() => void playTrack(item, tracks)}
                      onLongPress={() => {
                        confirmSelection();
                        openAddToPlaylist(item);
                      }}
                      delayLongPress={350}
                      style={({ pressed }) => [
                        styles.card,
                        pressed && styles.cardPressed,
                      ]}
                      accessibilityHint="Mantén pulsado para añadir a una lista"
                    >
                      {item.artwork ? (
                        <Image
                          source={{ uri: item.artwork }}
                          style={styles.cardArtwork}
                        />
                      ) : (
                        <View style={[styles.cardArtwork, styles.cardFallback]}>
                          <Ionicons
                            name="musical-notes"
                            size={28}
                            color={colors.textMuted}
                          />
                        </View>
                      )}
                      <Text numberOfLines={2} style={styles.cardTitle}>
                        {item.title}
                      </Text>
                      <Text numberOfLines={1} style={styles.cardArtist}>
                        {item.artist}
                      </Text>
                    </Pressable>
                  )}
                />
                <Text style={styles.sectionTitle}>Tendencias globales</Text>
              </>
            ) : null}
          </View>
        }
        renderItem={({ item }) => (
          <TrackRow
            track={item}
            onPress={(track) => void playTrack(track, tracks)}
            isActive={currentTrack?.id === item.id}
            isPlaying={isPlaying}
            isLoading={loadingTrackId === item.id}
            isFavorite={favoriteIds.has(item.id)}
            isDownloaded={downloadedIds.has(item.id)}
          />
        )}
        ListEmptyComponent={
          !loading && !error && tracks.length === 0 ? (
            <Text style={styles.emptyText}>
              No hay tendencias disponibles ahora mismo.
            </Text>
          ) : null
        }
        ListFooterComponent={<View style={{ height: 24 }} />}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  topGradient: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    height: 260,
  },
  listContent: {
    paddingHorizontal: layout.screenPadding - 8,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginLeft: 8,
    marginBottom: 14,
  },
  brandLogo: {
    width: 30,
    height: 30,
    borderRadius: 8,
  },
  brandName: {
    color: colors.textSecondary,
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.6,
    marginLeft: 8,
  },
  greeting: {
    color: colors.text,
    fontSize: 26,
    fontWeight: '700',
    marginLeft: 8,
    marginBottom: 20,
  },
  loadingBox: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 8,
  },
  loadingText: {
    color: colors.textSecondary,
    fontSize: 13,
    marginLeft: 10,
  },
  errorBox: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: 20,
    marginHorizontal: 8,
    marginBottom: 16,
  },
  errorText: {
    color: colors.textSecondary,
    fontSize: 13,
    textAlign: 'center',
    marginTop: 8,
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
    fontSize: 20,
    fontWeight: '700',
    marginLeft: 8,
    marginTop: 8,
    marginBottom: 12,
  },
  carousel: {
    paddingLeft: 8,
    paddingRight: 8,
    paddingBottom: 14,
  },
  card: {
    width: 138,
    marginRight: 12,
  },
  cardPressed: {
    opacity: 0.7,
  },
  cardArtwork: {
    width: 138,
    height: 138,
    borderRadius: radius.md,
    backgroundColor: colors.card,
  },
  cardFallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '600',
    marginTop: 8,
  },
  cardArtist: {
    color: colors.textSecondary,
    fontSize: 12,
    marginTop: 3,
  },
  emptyText: {
    color: colors.textSecondary,
    fontSize: 14,
    textAlign: 'center',
    marginTop: 32,
    marginHorizontal: 24,
  },
});
