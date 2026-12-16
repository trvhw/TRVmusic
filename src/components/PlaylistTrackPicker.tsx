import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { searchTracks } from '../api/deezer';
import { usePlayback } from '../player/PlaybackProvider';
import { colors, radius } from '../theme';
import type { Track } from '../types';
import { errorMessage } from '../utils/format';

interface PlaylistTrackPickerProps {
  visible: boolean;
  playlistId: string;
  onClose: () => void;
}

/** Search sheet that adds tracks straight into a playlist. */
export function PlaylistTrackPicker({
  visible,
  playlistId,
  onClose,
}: PlaylistTrackPickerProps) {
  const insets = useSafeAreaInsets();
  const {
    playlists,
    playlistTracks,
    addTrackToPlaylist,
    removeTrackFromPlaylist,
  } = usePlayback();

  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Track[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const term = query.trim();
  const playlist = playlists.find((item) => item.id === playlistId);
  const addedIds = new Set(
    (playlistTracks[playlistId] ?? []).map((track) => track.id)
  );

  useEffect(() => {
    if (!visible) {
      setQuery('');
      setResults([]);
      setError(null);
      return;
    }

    if (term.length < 2) {
      setResults([]);
      setLoading(false);
      setError(null);
      return;
    }

    let active = true;
    setLoading(true);
    setError(null);

    const timer = setTimeout(async () => {
      try {
        const tracks = await searchTracks(term);

        if (!active) {
          return;
        }

        setResults(tracks);
      } catch (searchError) {
        if (active) {
          setError(errorMessage(searchError));
          setResults([]);
        }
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
  }, [term, visible]);

  const handleToggle = (track: Track) => {
    if (addedIds.has(track.id)) {
      removeTrackFromPlaylist(playlistId, track.id);
      return;
    }

    addTrackToPlaylist(playlistId, track);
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
            <Text style={styles.headerEyebrow}>AÑADIR CANCIONES</Text>
            <Text style={styles.headerTitle} numberOfLines={1}>
              {playlist?.name ?? 'Lista'}
            </Text>
          </View>

          <View style={styles.headerButton}>
            <Text style={styles.headerCount}>
              {(playlistTracks[playlistId] ?? []).length}
            </Text>
          </View>
        </View>

        <View style={styles.searchBox}>
          <Ionicons name="search" size={18} color={colors.textSecondary} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Busca una canción o artista"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
            autoCorrect={false}
            autoCapitalize="none"
            returnKeyType="search"
            selectionColor={colors.accent}
          />
          {loading ? (
            <ActivityIndicator size="small" color={colors.accent} />
          ) : query.length > 0 ? (
            <Pressable onPress={() => setQuery('')} hitSlop={10}>
              <Ionicons
                name="close-circle"
                size={17}
                color={colors.textSecondary}
              />
            </Pressable>
          ) : null}
        </View>

        <FlatList
          data={results}
          keyExtractor={(item) => `pick-${item.id}`}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: insets.bottom + 24 },
          ]}
          ListEmptyComponent={
            <View style={styles.messageBox}>
              {error ? (
                <>
                  <Ionicons
                    name="alert-circle-outline"
                    size={26}
                    color={colors.textSecondary}
                  />
                  <Text style={styles.messageText}>{error}</Text>
                </>
              ) : term.length < 2 ? (
                <>
                  <Ionicons
                    name="search-outline"
                    size={26}
                    color={colors.textMuted}
                  />
                  <Text style={styles.messageText}>
                    Escribe al menos dos letras para buscar canciones que añadir
                    a esta lista.
                  </Text>
                </>
              ) : !loading ? (
                <Text style={styles.messageText}>
                  No encontramos “{term}”.
                </Text>
              ) : null}
            </View>
          }
          renderItem={({ item }) => {
            const added = addedIds.has(item.id);

            return (
              <Pressable
                onPress={() => handleToggle(item)}
                style={({ pressed }) => [
                  styles.row,
                  pressed && styles.rowPressed,
                ]}
                accessibilityRole="button"
                accessibilityLabel={
                  added ? `Quitar ${item.title}` : `Añadir ${item.title}`
                }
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
                  <Text numberOfLines={1} style={styles.rowTitle}>
                    {item.title}
                  </Text>
                  <Text numberOfLines={1} style={styles.rowArtist}>
                    {item.artist}
                  </Text>
                </View>

                <Ionicons
                  name={added ? 'checkmark-circle' : 'add-circle-outline'}
                  size={24}
                  color={added ? colors.accent : colors.textSecondary}
                />
              </Pressable>
            );
          }}
        />
      </View>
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
    paddingBottom: 10,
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
  headerCount: {
    color: colors.accent,
    fontSize: 13,
    fontWeight: '700',
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.card,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    height: 46,
    marginHorizontal: 18,
  },
  input: {
    flex: 1,
    color: colors.text,
    fontSize: 15,
    marginHorizontal: 8,
    paddingVertical: 0,
  },
  listContent: {
    paddingHorizontal: 14,
    paddingTop: 10,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 6,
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
  rowArtist: {
    color: colors.textSecondary,
    fontSize: 12,
    marginTop: 3,
  },
  messageBox: {
    alignItems: 'center',
    paddingTop: 40,
    paddingHorizontal: 28,
  },
  messageText: {
    color: colors.textSecondary,
    fontSize: 13,
    textAlign: 'center',
    marginTop: 10,
    lineHeight: 19,
  },
});
