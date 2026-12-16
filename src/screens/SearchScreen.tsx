import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  FlatList,
  Image,
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { getArtistTopTracks, searchArtists, searchTracks } from '../api/deezer';
import { ArtistDiscographyModal } from '../components/ArtistDiscographyModal';
import { TrackRow } from '../components/TrackRow';
import { searchYouTubeTracks } from '../native/AudioExtractor';
import { usePlayback } from '../player/PlaybackProvider';
import { colors, layout, radius } from '../theme';
import type { ArtistSummary, Track } from '../types';
import { errorMessage } from '../utils/format';

const CATALOG_SUGGESTIONS = [
  'Bad Bunny',
  'Rosalía',
  'The Weeknd',
  'Daft Punk',
  'Quevedo',
  'Taylor Swift',
  'Coldplay',
  'Karol G',
];

const YOUTUBE_SUGGESTIONS = [
  'Kronométrame',
  'Tu récord me la pela',
  'Celtas Cortos 20 de abril',
  'beef rap español',
];

type SearchSource = 'catalog' | 'youtube';

export function SearchScreen() {
  const insets = useSafeAreaInsets();
  const {
    playTrack,
    currentTrack,
    isPlaying,
    loadingTrackId,
    favoriteIds,
    downloads,
  } = usePlayback();

  const [query, setQuery] = useState('');
  const [source, setSource] = useState<SearchSource>('catalog');
  const [results, setResults] = useState<Track[]>([]);
  const [artists, setArtists] = useState<ArtistSummary[]>([]);
  const [selectedArtist, setSelectedArtist] = useState<ArtistSummary | null>(
    null
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searched, setSearched] = useState(false);
  const [retryKey, setRetryKey] = useState(0);
  const [mixArtist, setMixArtist] = useState<ArtistSummary | null>(null);
  const [mixTracks, setMixTracks] = useState<Track[]>([]);
  const [mixLoading, setMixLoading] = useState(false);
  const [mixPlaying, setMixPlaying] = useState(false);
  const [mixError, setMixError] = useState<string | null>(null);

  const downloadedIds = new Set(downloads.map((entry) => entry.id));
  const featuredArtist = source === 'catalog' ? artists[0] ?? null : null;
  const term = query.trim();
  const suggestions = source === 'youtube' ? YOUTUBE_SUGGESTIONS : CATALOG_SUGGESTIONS;

  useEffect(() => {
    if (term.length < 2) {
      setResults([]);
      setArtists([]);
      setMixArtist(null);
      setMixError(null);
      setLoading(false);
      setError(null);
      setSearched(false);
      return;
    }

    let active = true;
    setLoading(true);
    setError(null);
    setResults([]);
    setArtists([]);
    setMixArtist(null);
    setMixError(null);

    const timer = setTimeout(async () => {
      try {
        const [tracks, foundArtists] =
          source === 'youtube'
            ? [await searchYouTubeTracks(term), [] as ArtistSummary[]]
            : await Promise.all([searchTracks(term), searchArtists(term)]);

        if (!active) {
          return;
        }

        setResults(tracks);
        setArtists(foundArtists);
        setSearched(true);
      } catch (searchError) {
        if (!active) {
          return;
        }

        setError(errorMessage(searchError));
        setResults([]);
        setSearched(true);
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }, 450);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [term, retryKey, source]);

  useEffect(() => {
    if (!mixArtist || selectedArtist) {
      return;
    }

    const subscription = BackHandler.addEventListener(
      'hardwareBackPress',
      () => {
        setMixArtist(null);
        return true;
      }
    );

    return () => subscription.remove();
  }, [mixArtist, selectedArtist]);

  useEffect(() => {
    if (!mixArtist) {
      setMixTracks([]);
      setMixError(null);
      setMixLoading(false);
      return;
    }

    let active = true;
    setMixLoading(true);
    setMixError(null);
    setMixTracks([]);

    getArtistTopTracks(mixArtist.id, 30)
      .then((tracks) => {
        if (active) {
          setMixTracks(tracks);
        }
      })
      .catch((loadError: unknown) => {
        if (active) {
          setMixError(errorMessage(loadError));
        }
      })
      .finally(() => {
        if (active) {
          setMixLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [mixArtist]);

  async function playArtistMix(artist: ArtistSummary) {
    setMixPlaying(true);
    setMixError(null);

    try {
      const tracks =
        mixArtist?.id === artist.id && mixTracks.length > 0
          ? mixTracks
          : await getArtistTopTracks(artist.id, 30);

      const first = tracks[0];

      if (!first) {
        setMixError(`No hay temas populares de ${artist.name}.`);
        return;
      }

      await playTrack(first, tracks, `Mix de ${artist.name}`);
    } catch (playError: unknown) {
      setMixError(errorMessage(playError));
    } finally {
      setMixPlaying(false);
    }
  }

  const showSuggestions = term.length < 2;

  return (
    <View style={styles.container}>
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <Text style={styles.title}>Buscar</Text>

        <View style={styles.searchBox}>
          <Ionicons name="search" size={19} color={colors.textSecondary} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="¿Qué quieres escuchar?"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
            autoCorrect={false}
            autoCapitalize="none"
            returnKeyType="search"
            selectionColor={colors.accent}
            onSubmitEditing={() => Keyboard.dismiss()}
          />
          {loading ? (
            <ActivityIndicator size="small" color={colors.accent} />
          ) : query.length > 0 ? (
            <Pressable onPress={() => setQuery('')} hitSlop={10}>
              <Ionicons
                name="close-circle"
                size={18}
                color={colors.textSecondary}
              />
            </Pressable>
          ) : null}
        </View>

        <View style={styles.sourceRow}>
          <Pressable
            onPress={() => setSource('catalog')}
            style={[styles.sourcePill, source === 'catalog' && styles.sourcePillActive]}
            accessibilityRole="button"
            accessibilityLabel="Buscar en el catálogo"
          >
            <Text
              style={[
                styles.sourceText,
                source === 'catalog' && styles.sourceTextActive,
              ]}
            >
              Catálogo
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setSource('youtube')}
            style={[styles.sourcePill, source === 'youtube' && styles.sourcePillActive]}
            accessibilityRole="button"
            accessibilityLabel="Buscar inéditos en YouTube"
          >
            <Text
              style={[
                styles.sourceText,
                source === 'youtube' && styles.sourceTextActive,
              ]}
            >
              YouTube / Inéditos
            </Text>
          </Pressable>
        </View>
      </View>

      {showSuggestions ? (
        <View style={styles.suggestions}>
          <Text style={styles.sectionTitle}>
            {source === 'youtube' ? 'Prueba con un inédito' : 'Búsquedas populares'}
          </Text>
          <View style={styles.chips}>
            {suggestions.map((suggestion) => (
              <Pressable
                key={suggestion}
                onPress={() => setQuery(suggestion)}
                style={({ pressed }) => [
                  styles.chip,
                  pressed && styles.chipPressed,
                ]}
              >
                <Text style={styles.chipText}>{suggestion}</Text>
              </Pressable>
            ))}
          </View>
          <View style={styles.hintBox}>
            <Ionicons
              name="headset-outline"
              size={20}
              color={colors.textMuted}
            />
            <Text style={styles.hintText}>
              {source === 'youtube'
                ? 'Busca beefs, maquetas e inéditos que no están en Deezer. Se reproducen, se descargan y se pueden guardar en tus listas.'
                : 'Busca una canción o un artista. Si es un grupo, abre su discografía, entra en un álbum y reproduce la canción que quieras.'}
            </Text>
          </View>
        </View>
      ) : (
        <FlatList
          data={error ? [] : results}
          keyExtractor={(item) => `search-${item.id}`}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.listContent}
          renderItem={({ item }) => (
            <TrackRow
              track={item}
              onPress={(track) =>
                void playTrack(
                  track,
                  results,
                  source === 'youtube' ? 'YouTube / Inéditos' : null
                )
              }
              isActive={currentTrack?.id === item.id}
              isPlaying={isPlaying}
              isLoading={loadingTrackId === item.id}
              isFavorite={favoriteIds.has(item.id)}
              isDownloaded={downloadedIds.has(item.id)}
            />
          )}
          ListHeaderComponent={
            <View>
              {error ? (
                <View style={styles.messageBox}>
                  <Ionicons
                    name="alert-circle-outline"
                    size={26}
                    color={colors.textSecondary}
                  />
                  <Text style={styles.messageText}>{error}</Text>
                  <Pressable
                    style={styles.retryButton}
                    onPress={() => setRetryKey((key) => key + 1)}
                  >
                    <Text style={styles.retryText}>Reintentar</Text>
                  </Pressable>
                </View>
              ) : null}

              {loading ? (
                <View style={styles.messageBox}>
                  <ActivityIndicator color={colors.accent} />
                  <Text style={styles.messageText}>
                    {source === 'youtube'
                      ? `Buscando “${term}” en YouTube…`
                      : `Buscando “${term}”…`}
                  </Text>
                </View>
              ) : null}

              {!loading && !error && source === 'catalog' && featuredArtist ? (
                <Pressable
                  onPress={() => {
                    Keyboard.dismiss();
                    setMixArtist(featuredArtist);
                  }}
                  style={({ pressed }) => [
                    styles.mixCard,
                    pressed && styles.mixCardPressed,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={`Abrir el mix de ${featuredArtist.name}`}
                >
                  {featuredArtist.picture ? (
                    <Image
                      source={{ uri: featuredArtist.picture }}
                      style={styles.mixPicture}
                    />
                  ) : (
                    <View style={[styles.mixPicture, styles.mixPictureFallback]}>
                      <Ionicons name="person" size={28} color={colors.textMuted} />
                    </View>
                  )}
                  <View style={styles.mixTexts}>
                    <Text numberOfLines={2} style={styles.mixTitle}>
                      Mix de {featuredArtist.name}
                    </Text>
                    <Text numberOfLines={2} style={styles.mixSubtitle}>
                      Top 30 más escuchadas · {featuredArtist.name}
                    </Text>
                  </View>
                  <Pressable
                    onPress={(event) => {
                      event.stopPropagation();
                      Keyboard.dismiss();
                      void playArtistMix(featuredArtist);
                    }}
                    style={styles.mixPlay}
                    accessibilityRole="button"
                    accessibilityLabel={`Reproducir el mix de ${featuredArtist.name}`}
                  >
                    {mixPlaying ? (
                      <ActivityIndicator color={colors.background} />
                    ) : (
                      <Ionicons name="play" size={22} color={colors.background} />
                    )}
                  </Pressable>
                </Pressable>
              ) : null}

              {mixError && !mixArtist ? (
                <Text style={styles.mixError}>{mixError}</Text>
              ) : null}

              {!loading && !error && source === 'catalog' && artists.length > 0 ? (
                <View style={styles.artistBlock}>
                  <Text style={styles.sectionTitle}>Artistas</Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    keyboardShouldPersistTaps="handled"
                    contentContainerStyle={styles.artistRow}
                  >
                    {artists.map((artist) => (
                      <Pressable
                        key={artist.id}
                        onPress={() => {
                          Keyboard.dismiss();
                          setSelectedArtist(artist);
                        }}
                        style={({ pressed }) => [
                          styles.artistCard,
                          pressed && styles.artistCardPressed,
                        ]}
                        accessibilityRole="button"
                        accessibilityLabel={`Ver la discografía de ${artist.name}`}
                      >
                        {artist.picture ? (
                          <Image
                            source={{ uri: artist.picture }}
                            style={styles.artistPicture}
                          />
                        ) : (
                          <View
                            style={[
                              styles.artistPicture,
                              styles.artistPictureFallback,
                            ]}
                          >
                            <Ionicons
                              name="person"
                              size={28}
                              color={colors.textMuted}
                            />
                          </View>
                        )}
                        <Text numberOfLines={2} style={styles.artistName}>
                          {artist.name}
                        </Text>
                      </Pressable>
                    ))}
                  </ScrollView>
                  {results.length > 0 ? (
                    <Text style={[styles.sectionTitle, styles.songsTitle]}>
                      Canciones
                    </Text>
                  ) : null}
                </View>
              ) : null}
            </View>
          }
          ListEmptyComponent={
            !loading && searched && !error && artists.length === 0 ? (
              <View style={styles.messageBox}>
                <Ionicons
                  name="search-outline"
                  size={26}
                  color={colors.textMuted}
                />
                <Text style={styles.emptyTitle}>
                  No encontramos “{term}”
                </Text>
                <Text style={styles.messageText}>
                  {source === 'youtube'
                    ? 'Prueba con el nombre del tema o del beef.'
                    : 'Prueba con el nombre del artista o con otra canción.'}
                </Text>
              </View>
            ) : null
          }
          ListFooterComponent={<View style={{ height: 24 }} />}
        />
      )}

      {mixArtist ? (
        <View style={styles.mixDetail}>
          <View style={[styles.mixHeader, { paddingTop: insets.top + 8 }]}>
            <Pressable
              onPress={() => setMixArtist(null)}
              hitSlop={12}
              style={styles.mixBack}
              accessibilityRole="button"
              accessibilityLabel="Volver a la búsqueda"
            >
              <Ionicons name="chevron-back" size={26} color={colors.text} />
            </Pressable>
            <View style={styles.mixHeaderTexts}>
              <Text style={styles.mixEyebrow}>TOP MIX</Text>
              <Text numberOfLines={1} style={styles.mixHeaderTitle}>
                Mix de {mixArtist.name}
              </Text>
            </View>
            <Pressable
              onPress={() => void playArtistMix(mixArtist)}
              style={styles.mixPlay}
              accessibilityRole="button"
              accessibilityLabel="Reproducir el mix"
            >
              {mixPlaying ? (
                <ActivityIndicator color={colors.background} />
              ) : (
                <Ionicons name="play" size={22} color={colors.background} />
              )}
            </Pressable>
          </View>

          <FlatList
            data={mixError ? [] : mixTracks}
            keyExtractor={(item) => `mix-${item.id}`}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.listContent}
            renderItem={({ item, index }) => (
              <TrackRow
                track={item}
                rank={index + 1}
                onPress={(track) =>
                  void playTrack(track, mixTracks, `Mix de ${mixArtist.name}`)
                }
                isActive={currentTrack?.id === item.id}
                isPlaying={isPlaying}
                isLoading={loadingTrackId === item.id}
                isFavorite={favoriteIds.has(item.id)}
                isDownloaded={downloadedIds.has(item.id)}
              />
            )}
            ListHeaderComponent={
              mixLoading ? (
                <View style={styles.messageBox}>
                  <ActivityIndicator color={colors.accent} />
                  <Text style={styles.messageText}>
                    Cargando el top de {mixArtist.name}…
                  </Text>
                </View>
              ) : mixError ? (
                <View style={styles.messageBox}>
                  <Text style={styles.messageText}>{mixError}</Text>
                </View>
              ) : (
                <Text style={styles.mixListSubtitle}>
                  Top {mixTracks.length} más escuchadas · {mixArtist.name}
                </Text>
              )
            }
            ListEmptyComponent={
              !mixLoading && !mixError ? (
                <Text style={styles.messageText}>
                  No hay temas populares de este artista.
                </Text>
              ) : null
            }
          />
        </View>
      ) : null}

      <ArtistDiscographyModal
        artist={selectedArtist}
        onClose={() => setSelectedArtist(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    paddingHorizontal: layout.screenPadding,
    paddingBottom: 10,
  },
  title: {
    color: colors.text,
    fontSize: 26,
    fontWeight: '700',
    marginBottom: 14,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.card,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    height: 46,
  },
  sourceRow: {
    flexDirection: 'row',
    marginTop: 12,
  },
  sourcePill: {
    borderRadius: radius.pill,
    backgroundColor: colors.card,
    paddingHorizontal: 14,
    paddingVertical: 8,
    marginRight: 8,
  },
  sourcePillActive: {
    backgroundColor: colors.text,
  },
  sourceText: {
    color: colors.textSecondary,
    fontSize: 13,
    fontWeight: '700',
  },
  sourceTextActive: {
    color: colors.background,
  },
  input: {
    flex: 1,
    color: colors.text,
    fontSize: 15,
    marginHorizontal: 8,
    paddingVertical: 0,
  },
  suggestions: {
    paddingHorizontal: layout.screenPadding,
    paddingTop: 8,
  },
  sectionTitle: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 12,
  },
  mixCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.elevated,
    borderRadius: radius.lg,
    padding: 12,
    marginTop: 8,
    marginBottom: 8,
    marginHorizontal: 12,
  },
  mixCardPressed: {
    backgroundColor: colors.cardPressed,
  },
  mixPicture: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: colors.card,
  },
  mixPictureFallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  mixTexts: {
    flex: 1,
    marginHorizontal: 12,
  },
  mixTitle: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '800',
  },
  mixSubtitle: {
    color: colors.textSecondary,
    fontSize: 12,
    marginTop: 4,
    lineHeight: 16,
  },
  mixPlay: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mixError: {
    color: colors.danger,
    fontSize: 12,
    marginHorizontal: 12,
    marginBottom: 8,
  },
  mixDetail: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: colors.background,
    zIndex: 15,
  },
  mixHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingBottom: 8,
  },
  mixBack: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mixHeaderTexts: {
    flex: 1,
  },
  mixEyebrow: {
    color: colors.textSecondary,
    fontSize: 9,
    letterSpacing: 1.4,
    fontWeight: '600',
  },
  mixHeaderTitle: {
    color: colors.text,
    fontSize: 18,
    fontWeight: '800',
    marginTop: 2,
  },
  mixListSubtitle: {
    color: colors.textSecondary,
    fontSize: 13,
    marginHorizontal: 12,
    marginBottom: 8,
  },
  artistBlock: {
    paddingTop: 6,
    marginBottom: 4,
  },
  artistRow: {
    paddingRight: 8,
    paddingBottom: 4,
  },
  artistCard: {
    width: 108,
    marginRight: 14,
    alignItems: 'center',
  },
  artistCardPressed: {
    opacity: 0.7,
  },
  artistPicture: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: colors.card,
  },
  artistPictureFallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  artistName: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
    marginTop: 8,
  },
  songsTitle: {
    marginTop: 18,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  chip: {
    backgroundColor: colors.card,
    borderRadius: radius.pill,
    paddingHorizontal: 14,
    paddingVertical: 8,
    marginRight: 8,
    marginBottom: 8,
  },
  chipPressed: {
    backgroundColor: colors.cardPressed,
  },
  chipText: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '500',
  },
  hintBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: 14,
    marginTop: 18,
  },
  hintText: {
    color: colors.textSecondary,
    fontSize: 12,
    lineHeight: 17,
    marginLeft: 10,
    flex: 1,
  },
  listContent: {
    paddingHorizontal: layout.screenPadding - 12,
  },
  messageBox: {
    alignItems: 'center',
    paddingVertical: 32,
    paddingHorizontal: 24,
  },
  messageText: {
    color: colors.textSecondary,
    fontSize: 13,
    textAlign: 'center',
    marginTop: 8,
  },
  emptyTitle: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '600',
    marginTop: 10,
    textAlign: 'center',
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
