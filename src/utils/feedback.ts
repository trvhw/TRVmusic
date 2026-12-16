import { Vibration } from 'react-native';

/** Short confirmation when a long-press opens an action. */
export function confirmSelection(): void {
  Vibration.vibrate(15);
}
