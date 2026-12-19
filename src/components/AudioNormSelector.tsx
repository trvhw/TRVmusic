import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { AudioNormalizationMode } from '../native/AudioExtractor';
import { colors, radius } from '../theme';

const OPTIONS: {
  id: AudioNormalizationMode;
  label: string;
  hint: string;
}[] = [
  {
    id: 'off',
    label: 'Off',
    hint: 'Sonido puro de estudio sin procesar',
  },
  {
    id: 'balanced',
    label: 'Equilibrado',
    hint: 'Iguala el volumen manteniendo la pegada',
  },
  {
    id: 'loud',
    label: 'Carretera',
    hint: 'Más volumen y limitador firme para ruido de fondo',
  },
];

interface AudioNormSelectorProps {
  mode: AudioNormalizationMode;
  onChange: (mode: AudioNormalizationMode) => void;
  compact?: boolean;
}

export function AudioNormSelector({
  mode,
  onChange,
  compact = false,
}: AudioNormSelectorProps) {
  const active = OPTIONS.find((option) => option.id === mode) ?? OPTIONS[1];

  return (
    <View style={[styles.wrap, compact && styles.wrapCompact]}>
      {compact ? null : (
        <Text style={styles.title}>Normalización de audio</Text>
      )}
      <View style={styles.row}>
        {OPTIONS.map((option) => {
          const selected = option.id === mode;

          return (
            <Pressable
              key={option.id}
              onPress={() => onChange(option.id)}
              style={[styles.pill, selected && styles.pillActive]}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              accessibilityLabel={`${option.label}. ${option.hint}`}
            >
              <Text style={[styles.pillText, selected && styles.pillTextActive]}>
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={[styles.hint, compact && styles.hintCompact]}>
        {active.hint}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    backgroundColor: colors.card,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 12,
    marginTop: 14,
  },
  wrapCompact: {
    backgroundColor: 'transparent',
    paddingHorizontal: 0,
    paddingVertical: 0,
    marginTop: 22,
  },
  title: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 10,
  },
  row: {
    flexDirection: 'row',
    gap: 8,
  },
  pill: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.elevated,
    borderRadius: radius.pill,
    paddingVertical: 8,
    paddingHorizontal: 6,
  },
  pillActive: {
    backgroundColor: colors.accent,
  },
  pillText: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '700',
  },
  pillTextActive: {
    color: '#000000',
  },
  hint: {
    color: colors.textSecondary,
    fontSize: 12,
    lineHeight: 16,
    marginTop: 8,
  },
  hintCompact: {
    textAlign: 'center',
    color: colors.textMuted,
  },
});
