import React, { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { colors, radius } from '../theme';

interface PlaylistNameModalProps {
  visible: boolean;
  title: string;
  submitLabel: string;
  initialValue?: string;
  placeholder?: string;
  onSubmit: (name: string) => void;
  onClose: () => void;
}

/** Small dialog used both to create a playlist and to rename one. */
export function PlaylistNameModal({
  visible,
  title,
  submitLabel,
  initialValue = '',
  placeholder = 'Nombre de la lista',
  onSubmit,
  onClose,
}: PlaylistNameModalProps) {
  const [name, setName] = useState(initialValue);

  useEffect(() => {
    if (visible) {
      setName(initialValue);
    }
  }, [visible, initialValue]);

  const trimmed = name.trim();

  const handleSubmit = () => {
    if (!trimmed) {
      return;
    }

    onSubmit(trimmed);
    onClose();
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <Pressable style={styles.backdrop} onPress={onClose}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <Pressable style={styles.card} onPress={(event) => event.stopPropagation()}>
            <Text style={styles.title}>{title}</Text>

            <TextInput
              value={name}
              onChangeText={setName}
              placeholder={placeholder}
              placeholderTextColor={colors.textMuted}
              style={styles.input}
              autoFocus
              autoCorrect={false}
              maxLength={60}
              returnKeyType="done"
              onSubmitEditing={handleSubmit}
              selectionColor={colors.accent}
            />

            <View style={styles.actions}>
              <Pressable
                onPress={onClose}
                style={styles.cancelButton}
                accessibilityRole="button"
              >
                <Text style={styles.cancelText}>Cancelar</Text>
              </Pressable>

              <Pressable
                onPress={handleSubmit}
                disabled={trimmed.length === 0}
                style={[
                  styles.submitButton,
                  trimmed.length === 0 && styles.submitButtonDisabled,
                ]}
                accessibilityRole="button"
              >
                <Text style={styles.submitText}>{submitLabel}</Text>
              </Pressable>
            </View>
          </Pressable>
        </KeyboardAvoidingView>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  card: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: colors.elevated,
    borderRadius: radius.lg,
    padding: 20,
  },
  title: {
    color: colors.text,
    fontSize: 18,
    fontWeight: '700',
    marginBottom: 14,
  },
  input: {
    backgroundColor: colors.card,
    borderRadius: radius.md,
    color: colors.text,
    fontSize: 15,
    paddingHorizontal: 14,
    height: 48,
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    marginTop: 18,
  },
  cancelButton: {
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  cancelText: {
    color: colors.textSecondary,
    fontSize: 14,
    fontWeight: '600',
  },
  submitButton: {
    backgroundColor: colors.accent,
    borderRadius: radius.pill,
    paddingHorizontal: 20,
    paddingVertical: 10,
    marginLeft: 6,
  },
  submitButtonDisabled: {
    opacity: 0.35,
  },
  submitText: {
    color: colors.background,
    fontSize: 14,
    fontWeight: '700',
  },
});
