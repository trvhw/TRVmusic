import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import {
  Dimensions,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { usePlayback } from '../player/PlaybackProvider';
import { colors, radius } from '../theme';

/**
 * Bottom sheet used to drop a track into one of the user's playlists.
 *
 * It is driven by the provider (`addToPlaylistTarget`) so any screen or row can
 * open it without threading callbacks through the component tree.
 */
export function AddToPlaylistSheet() {
  const insets = useSafeAreaInsets();
  const {
    addToPlaylistTarget,
    closeAddToPlaylist,
    playlists,
    playlistTracks,
    addTrackToPlaylist,
    removeTrackFromPlaylist,
    createPlaylist,
  } = usePlayback();

  const [name, setName] = useState('');

  const visible = addToPlaylistTarget != null;
  const windowHeight = Dimensions.get('window').height;
  const sheetMinHeight = Math.round(windowHeight * 0.55);
  const sheetMaxHeight = Math.round(windowHeight * 0.85);

  const tracksByPlaylist = playlistTracks;

  const handleClose = () => {
    setName('');
    closeAddToPlaylist();
  };

  const handleToggle = (playlistId: string) => {
    if (!addToPlaylistTarget) {
      return;
    }

    const alreadyIn = (tracksByPlaylist[playlistId] ?? []).some(
      (track) => track.id === addToPlaylistTarget.id
    );

    if (alreadyIn) {
      removeTrackFromPlaylist(playlistId, addToPlaylistTarget.id);
      return;
    }

    addTrackToPlaylist(playlistId, addToPlaylistTarget);
  };

  const handleCreate = () => {
    const trimmed = name.trim();

    if (!trimmed || !addToPlaylistTarget) {
      return;
    }

    const playlist = createPlaylist(trimmed);
    addTrackToPlaylist(playlist.id, addToPlaylistTarget);
    setName('');
  };

  const countLabel = useMemo(() => {
    if (!addToPlaylistTarget) {
      return '';
    }

    return addToPlaylistTarget.title;
  }, [addToPlaylistTarget]);

  if (!visible) {
    return null;
  }

  return (
    <Modal
      visible
      transparent
      animationType="slide"
      statusBarTranslucent
      onRequestClose={handleClose}
    >
      <Pressable style={styles.backdrop} onPress={handleClose}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.keyboard}
          keyboardVerticalOffset={Platform.OS === 'ios' ? insets.top : 0}
        >
          <Pressable
            style={[
              styles.sheet,
              {
                minHeight: sheetMinHeight,
                maxHeight: sheetMaxHeight,
                height: sheetMaxHeight,
                paddingBottom: insets.bottom + 20,
              },
            ]}
            onPress={(event) => event.stopPropagation()}
          >
            <View style={styles.grabber} />

            <View style={styles.header}>
              <View style={styles.headerTexts}>
                <Text style={styles.eyebrow}>AÑADIR A UNA LISTA</Text>
                <Text style={styles.title} numberOfLines={1}>
                  {countLabel}
                </Text>
              </View>

              <Pressable
                onPress={handleClose}
                hitSlop={10}
                style={styles.closeButton}
                accessibilityRole="button"
                accessibilityLabel="Cerrar"
              >
                <Ionicons name="close" size={20} color={colors.textSecondary} />
              </Pressable>
            </View>

            <View style={styles.createRow}>
              <Ionicons name="add" size={18} color={colors.accent} />
              <TextInput
                value={name}
                onChangeText={setName}
                placeholder="Nueva lista…"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
                autoCorrect={false}
                returnKeyType="done"
                onSubmitEditing={handleCreate}
                selectionColor={colors.accent}
              />
              <Pressable
                onPress={handleCreate}
                disabled={name.trim().length === 0}
                style={[
                  styles.createButton,
                  name.trim().length === 0 && styles.createButtonDisabled,
                ]}
                accessibilityRole="button"
                accessibilityLabel="Crear lista y añadir la canción"
              >
                <Text style={styles.createButtonText}>Crear</Text>
              </Pressable>
            </View>

            <FlatList
              data={playlists}
              keyExtractor={(item) => `sheet-${item.id}`}
              style={styles.list}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={[
                styles.listContent,
                { paddingBottom: insets.bottom + 28 },
              ]}
              ListEmptyComponent={
                <Text style={styles.emptyText}>
                  Todavía no tienes listas. Escribe un nombre arriba para crear
                  la primera y guardar esta canción.
                </Text>
              }
              renderItem={({ item }) => {
                const alreadyIn = (tracksByPlaylist[item.id] ?? []).some(
                  (track) => track.id === addToPlaylistTarget?.id
                );

                return (
                  <Pressable
                    onPress={() => handleToggle(item.id)}
                    style={({ pressed }) => [
                      styles.row,
                      pressed && styles.rowPressed,
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel={
                      alreadyIn
                        ? `Quitar de ${item.name}`
                        : `Añadir a ${item.name}`
                    }
                  >
                    <View style={styles.rowIcon}>
                      <Ionicons
                        name="musical-notes"
                        size={17}
                        color={colors.textSecondary}
                      />
                    </View>

                    <View style={styles.rowTexts}>
                      <Text numberOfLines={1} style={styles.rowTitle}>
                        {item.name}
                      </Text>
                      <Text style={styles.rowMeta}>
                        {item.trackCount}{' '}
                        {item.trackCount === 1 ? 'canción' : 'canciones'}
                      </Text>
                    </View>

                    <Ionicons
                      name={
                        alreadyIn ? 'checkmark-circle' : 'add-circle-outline'
                      }
                      size={24}
                      color={alreadyIn ? colors.accent : colors.textSecondary}
                    />
                  </Pressable>
                );
              }}
            />
          </Pressable>
        </KeyboardAvoidingView>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    justifyContent: 'flex-end',
  },
  keyboard: {
    width: '100%',
  },
  sheet: {
    backgroundColor: colors.elevated,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: 18,
    paddingTop: 10,
  },
  grabber: {
    alignSelf: 'center',
    width: 38,
    height: 4,
    borderRadius: radius.pill,
    backgroundColor: colors.border,
    marginBottom: 14,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 14,
  },
  headerTexts: {
    flex: 1,
  },
  eyebrow: {
    color: colors.textMuted,
    fontSize: 9,
    letterSpacing: 1.4,
    fontWeight: '700',
  },
  title: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '700',
    marginTop: 3,
  },
  closeButton: {
    width: 32,
    height: 32,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.card,
  },
  createRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.card,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    height: 46,
    marginBottom: 10,
  },
  input: {
    flex: 1,
    color: colors.text,
    fontSize: 14,
    marginHorizontal: 8,
    paddingVertical: 0,
  },
  createButton: {
    backgroundColor: colors.accent,
    borderRadius: radius.pill,
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  createButtonDisabled: {
    opacity: 0.35,
  },
  createButtonText: {
    color: colors.background,
    fontSize: 12,
    fontWeight: '700',
  },
  list: {
    flex: 1,
    marginTop: 4,
  },
  listContent: {
    flexGrow: 1,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 9,
    paddingHorizontal: 6,
    borderRadius: radius.md,
  },
  rowPressed: {
    backgroundColor: colors.card,
  },
  rowIcon: {
    width: 40,
    height: 40,
    borderRadius: radius.sm,
    backgroundColor: colors.card,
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
  rowMeta: {
    color: colors.textSecondary,
    fontSize: 12,
    marginTop: 2,
  },
  emptyText: {
    color: colors.textSecondary,
    fontSize: 13,
    lineHeight: 19,
    paddingVertical: 18,
    textAlign: 'center',
  },
});
