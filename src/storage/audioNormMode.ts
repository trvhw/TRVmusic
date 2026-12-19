import AsyncStorage from '@react-native-async-storage/async-storage';

import { getNormalizeVolumeEnabled } from '../db/database';
import type { AudioNormalizationMode } from '../native/AudioExtractor';

export const AUDIO_NORM_MODE_KEY = '@trvmusic_audio_norm_mode';

export const DEFAULT_AUDIO_NORM_MODE: AudioNormalizationMode = 'balanced';

function isAudioNormMode(value: string | null): value is AudioNormalizationMode {
  return value === 'off' || value === 'balanced' || value === 'loud';
}

/** Reads the saved profile. The old on/off switch maps to balanced or off. */
export async function getAudioNormMode(): Promise<AudioNormalizationMode> {
  try {
    const stored = await AsyncStorage.getItem(AUDIO_NORM_MODE_KEY);

    if (isAudioNormMode(stored)) {
      return stored;
    }
  } catch {
    // Fall through to the previous SQLite switch, then the default.
  }

  try {
    return getNormalizeVolumeEnabled() ? 'balanced' : 'off';
  } catch {
    return DEFAULT_AUDIO_NORM_MODE;
  }
}

export async function saveAudioNormMode(
  mode: AudioNormalizationMode
): Promise<void> {
  await AsyncStorage.setItem(AUDIO_NORM_MODE_KEY, mode);
}
