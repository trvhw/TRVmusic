import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { getTracksByCategory } from '../api/deezer';
import { TrackRow } from '../components/TrackRow';
import { usePlayback } from '../player/PlaybackProvider';
import { colors, layout, radius } from '../theme';
import type { CategoryRegion, MusicCategory, Track } from '../types';
import { errorMessage } from '../utils/format';

interface ExploreCategory extends MusicCategory {
  color: string;
  icon: keyof typeof Ionicons.glyphMap;
}

const CATEGORIES: ExploreCategory[] = [
  {
    id: 'pop',
    title: 'Pop',
    genreId: 132,
    query: 'pop',
    internationalQuery: 'pop hits',
    spainQuery: 'pop españa',
    color: '#E1337C',
    icon: 'sparkles',
  },
  {
    id: 'rap',
    title: 'Rap / Hip-Hop',
    genreId: 116,
    query: 'hip hop',
    internationalQuery: 'hip hop rap hits',
    spainQuery: 'rap español españa',
    color: '#F5A623',
    icon: 'mic',
  },
  {
    id: 'trap',
    title: 'Trap',
    query: 'trap',
    internationalQuery: 'trap hits',
    spainQuery: 'trap españa',
    color: '#7B61FF',
    icon: 'flash',
  },
  {
    id: 'rock',
    title: 'Rock',
    genreId: 152,
    query: 'rock',
    internationalQuery: 'rock hits',
    spainQuery: 'rock español',
    color: '#E85D4C',
    icon: 'musical-notes',
  },
  {
    id: 'metal',
    title: 'Metal',
    genreId: 464,
    query: 'metal',
    internationalQuery: 'metal hits',
    spainQuery: 'metal español',
    color: '#8E8E93',
    icon: 'skull',
  },
  {
    id: 'electronic',
    title: 'Electrónica',
    genreId: 106,
    query: 'electronic',
    internationalQuery: 'electronic dance hits',
    spainQuery: 'electronica españa',
    color: '#1DB9A0',
    icon: 'pulse',
  },
  {
    id: 'latino',
    title: 'Reggaetón / Latino',
    genreId: 197,
    query: 'reggaeton',
    internationalQuery: 'reggaeton hits',
    spainQuery: 'reggaeton españa',
    color: '#F07A3A',
    icon: 'flame',
  },
  {
    id: 'rnb',
    title: 'R&B / Soul',
    genreId: 165,
    query: 'r&b soul',
    internationalQuery: 'rnb soul hits',
    spainQuery: 'rnb soul españa',
    color: '#C45AB3',
    icon: 'heart',
  },
  {
    id: 'indie',
    title: 'Indie / Alternativo',
    genreId: 85,
    query: 'indie alternative',
    internationalQuery: 'indie alternative hits',
    spainQuery: 'indie españa',
    color: '#3D8BFF',
    icon: 'leaf',
  },
  {
    id: 'jazz',
    title: 'Jazz / Blues',
    genreId: 129,
    query: 'jazz blues',
    internationalQuery: 'jazz blues hits',
    spainQuery: 'jazz blues españa',
    color: '#C4A15A',
    icon: 'disc',
  },
];

export function ExploreScreen() {
  const insets = useSafeAreaInsets();
  const {
    playTrack,
    currentTrack,
    isPlaying,
    loadingTrackId,
    favoriteIds,
    downloads,
  } = usePlayback();

  const [category, setCategory] = useState<ExploreCategory | null>(null);
  const [region, setRegion] = useState<CategoryRegion>('international');
  const [tracks, setTracks] = useState<Track[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);

  const downloadedIds = new Set(downloads.map((entry) => entry.id));
  const queueTitle = category
    ? `${category.title} · ${region === 'spain' ? 'España' : 'Internacional'}`
    : '';

  useEffect(() => {
    if (!category) {
      return;
    }

    const subscription = BackHandler.addEventListener(
      'hardwareBackPress',
      () => {
        setCategory(null);
        return true;
      }
    );

    return () => subscription.remove();
  }, [category]);

  useEffect(() => {
    if (!category) {
      setTracks([]);
      setError(null);
      setLoading(false);
      return;
    }

    let active = true;
    setLoading(true);
    setError(null);
    setTracks([]);

    getTracksByCategory(category, region)
      .then((results) => {
        if (active) {
          setTracks(results);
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
  }, [category, region, retryKey]);

  function openCategory(item: ExploreCategory) {
    setRegion('international');
    setCategory(item);
  }

  return (
    <View style={styles.container}>
      <FlatList
        data={CATEGORIES}
        keyExtractor={(item) => item.id}
        numColumns={2}
        showsVerticalScrollIndicator={false}
        columnWrapperStyle={styles.row}
        contentContainerStyle={[
          styles.grid,
          { paddingTop: insets.top + 12, paddingBottom: 28 },
        ]}
        ListHeaderComponent={
          <View style={styles.header}>
            <Text style={styles.title}>Explorar</Text>
            <Text style={styles.subtitle}>
              Elige un estilo y escucha lo más escuchado
            </Text>
          </View>
        }
        renderItem={({ item }) => (
          <Pressable
            onPress={() => openCategory(item)}
            style={({ pressed }) => [
              styles.card,
              { backgroundColor: item.color },
              pressed && styles.cardPressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel={`Explorar ${item.title}`}
          >
            <Text style={styles.cardTitle}>{item.title}</Text>
            <Ionicons
              name={item.icon}
              size={72}
              color="rgba(255,255,255,0.28)"
              style={styles.cardIcon}
            />
          </Pressable>
        )}
      />

      {category ? (
        <View style={styles.detail}>
          <View style={[styles.detailHeader, { paddingTop: insets.top + 8 }]}>
            <Pressable
              onPress={() => setCategory(null)}
              hitSlop={12}
              style={styles.backButton}
              accessibilityRole="button"
              accessibilityLabel="Volver a categorías"
            >
              <Ionicons name="chevron-back" size={26} color={colors.text} />
            </Pressable>
            <View style={styles.detailTitles}>
              <Text style={styles.detailEyebrow}>CATEGORÍA</Text>
              <Text style={styles.detailTitle} numberOfLines={1}>
                {category.title}
              </Text>
            </View>
            <View style={[styles.swatch, { backgroundColor: category.color }]} />
          </View>

          <View style={styles.toolbar}>
            <View style={styles.pills}>
              <Pressable
                onPress={() => setRegion('international')}
                style={[
                  styles.pill,
                  region === 'international' && styles.pillActive,
                ]}
                accessibilityRole="button"
                accessibilityLabel="Canciones internacionales"
              >
                <Text
                  style={[
                    styles.pillText,
                    region === 'international' && styles.pillTextActive,
                  ]}
                >
                  Internacional
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setRegion('spain')}
                style={[styles.pill, region === 'spain' && styles.pillActive]}
                accessibilityRole="button"
                accessibilityLabel="Canciones de España en español"
              >
                <Text
                  style={[
                    styles.pillText,
                    region === 'spain' && styles.pillTextActive,
                  ]}
                >
                  España
                </Text>
              </Pressable>
            </View>
            <Pressable
              onPress={() => {
                const first = tracks[0];

                if (first) {
                  void playTrack(first, tracks, queueTitle);
                }
              }}
              disabled={loading || tracks.length === 0}
              style={({ pressed }) => [
                styles.playAll,
                (loading || tracks.length === 0) && styles.playAllDisabled,
                pressed && tracks.length > 0 && styles.playAllPressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel="Reproducir todo"
            >
              <Ionicons name="play" size={14} color={colors.background} />
              <Text style={styles.playAllText}>Reproducir todo</Text>
            </Pressable>
          </View>

          <FlatList
            data={error ? [] : tracks}
            keyExtractor={(item) => `explore-${category.id}-${item.id}`}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.trackList}
            renderItem={({ item }) => (
              <TrackRow
                track={item}
                onPress={(track) => void playTrack(track, tracks, queueTitle)}
                isActive={currentTrack?.id === item.id}
                isPlaying={isPlaying}
                isLoading={loadingTrackId === item.id}
                isFavorite={favoriteIds.has(item.id)}
                isDownloaded={downloadedIds.has(item.id)}
              />
            )}
            ListHeaderComponent={
              loading ? (
                <View style={styles.messageBox}>
                  <ActivityIndicator color={colors.accent} />
                  <Text style={styles.messageText}>Cargando {category.title}…</Text>
                </View>
              ) : error ? (
                <View style={styles.messageBox}>
                  <Text style={styles.messageText}>{error}</Text>
                  <Pressable
                    style={styles.retryButton}
                    onPress={() => setRetryKey((key) => key + 1)}
                  >
                    <Text style={styles.retryText}>Reintentar</Text>
                  </Pressable>
                </View>
              ) : null
            }
            ListEmptyComponent={
              !loading && !error ? (
                <Text style={styles.messageText}>
                  No hay canciones en esta categoría ahora mismo.
                </Text>
              ) : null
            }
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  grid: {
    paddingHorizontal: layout.screenPadding,
  },
  header: {
    marginBottom: 16,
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
  row: {
    justifyContent: 'space-between',
  },
  card: {
    width: '48%',
    height: 108,
    borderRadius: radius.lg,
    marginBottom: 12,
    padding: 14,
    overflow: 'hidden',
  },
  cardPressed: {
    opacity: 0.82,
  },
  cardTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
    maxWidth: '78%',
  },
  cardIcon: {
    position: 'absolute',
    right: -8,
    bottom: -12,
  },
  detail: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: colors.background,
    zIndex: 20,
  },
  detailHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingBottom: 8,
  },
  backButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailTitles: {
    flex: 1,
  },
  detailEyebrow: {
    color: colors.textSecondary,
    fontSize: 9,
    letterSpacing: 1.4,
    fontWeight: '600',
  },
  detailTitle: {
    color: colors.text,
    fontSize: 18,
    fontWeight: '800',
    marginTop: 2,
  },
  swatch: {
    width: 14,
    height: 28,
    borderRadius: radius.pill,
    marginRight: 8,
  },
  toolbar: {
    paddingHorizontal: layout.screenPadding,
    paddingBottom: 10,
  },
  pills: {
    flexDirection: 'row',
  },
  pill: {
    borderRadius: radius.pill,
    backgroundColor: colors.card,
    paddingHorizontal: 14,
    paddingVertical: 8,
    marginRight: 8,
  },
  pillActive: {
    backgroundColor: colors.text,
  },
  pillText: {
    color: colors.textSecondary,
    fontSize: 13,
    fontWeight: '700',
  },
  pillTextActive: {
    color: colors.background,
  },
  playAll: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: colors.accent,
    borderRadius: radius.pill,
    paddingHorizontal: 14,
    height: 36,
    marginTop: 10,
  },
  playAllDisabled: {
    opacity: 0.45,
  },
  playAllPressed: {
    backgroundColor: colors.accentDark,
  },
  playAllText: {
    color: colors.background,
    fontSize: 12,
    fontWeight: '800',
    marginLeft: 4,
  },
  trackList: {
    paddingHorizontal: layout.screenPadding - 12,
    paddingBottom: 28,
  },
  messageBox: {
    alignItems: 'center',
    paddingVertical: 28,
    paddingHorizontal: 24,
  },
  messageText: {
    color: colors.textSecondary,
    fontSize: 13,
    textAlign: 'center',
    marginTop: 8,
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
});
