import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { usePlayback } from '../player/PlaybackProvider';
import { colors, radius } from '../theme';

/**
 * Surfaces playback/extraction failures.
 *
 * Before this component the provider stored the error but nothing rendered it,
 * so a failed extraction looked like "nothing happens" with no hint at all.
 */
export function PlaybackErrorBanner() {
  const { error, clearError } = usePlayback();

  if (!error) {
    return null;
  }

  return (
    <Pressable
      onPress={clearError}
      style={({ pressed }) => [styles.banner, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel="Cerrar el aviso de error"
    >
      <View style={styles.icon}>
        <Ionicons name="alert-circle" size={18} color={colors.danger} />
      </View>

      <View style={styles.body}>
        <Text style={styles.title}>No se pudo reproducir</Text>
        <Text style={styles.message} numberOfLines={4}>
          {error}
        </Text>
      </View>

      <Ionicons name="close" size={16} color={colors.textSecondary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginHorizontal: 10,
    marginBottom: 6,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: radius.lg,
    backgroundColor: '#3A1D20',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.danger,
  },
  pressed: {
    opacity: 0.85,
  },
  icon: {
    paddingTop: 2,
  },
  body: {
    flex: 1,
    gap: 2,
  },
  title: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '700',
  },
  message: {
    color: colors.textSecondary,
    fontSize: 11,
    lineHeight: 15,
  },
});
