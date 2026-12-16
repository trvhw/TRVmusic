import { Ionicons } from '@expo/vector-icons';
import { useKeepAwake } from 'expo-keep-awake';
import React, { useEffect, useRef, useState } from 'react';
import { BackHandler, Image, PanResponder, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { setShowOverLockScreen } from '../native/AudioExtractor';
import { usePlayback } from '../player/PlaybackProvider';
import { confirmSelection } from '../utils/feedback';

interface GestureLockScreenProps {
  visible: boolean;
  onClose: () => void;
}

type Flash = 'next' | 'previous' | 'play' | 'pause' | null;

function clockLabel(date: Date): string {
  return date.toLocaleTimeString('es-ES', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function GestureLockScreen({ visible, onClose }: GestureLockScreenProps) {
  useKeepAwake();
  const insets = useSafeAreaInsets();
  const { currentTrack, isPlaying, next, previous, togglePlayPause } = usePlayback();
  const [clock, setClock] = useState(() => clockLabel(new Date()));
  const [flash, setFlash] = useState<Flash>(null);
  const lastTapAt = useRef(0);
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const moved = useRef(false);
  const startY = useRef(0);

  useEffect(() => {
    const timer = setInterval(() => setClock(clockLabel(new Date())), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!flash) return;
    const timer = setTimeout(() => setFlash(null), 700);
    return () => clearTimeout(timer);
  }, [flash]);

  useEffect(() => {
    if (!visible) return;

    setShowOverLockScreen(true);
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });

    return () => {
      setShowOverLockScreen(false);
      subscription.remove();
    };
  }, [onClose, visible]);

  const onNext = () => {
    confirmSelection();
    setFlash('next');
    void next();
  };

  const onPrevious = () => {
    confirmSelection();
    setFlash('previous');
    void previous();
  };

  const onToggle = () => {
    confirmSelection();
    setFlash(isPlaying ? 'pause' : 'play');
    void togglePlayPause();
  };

  const unlock = () => {
    confirmSelection();
    onClose();
  };

  const actions = useRef({ onNext, onPrevious, onToggle, unlock });
  actions.current = { onNext, onPrevious, onToggle, unlock };

  const clearLongPress = () => {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  };

  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (event) => {
        startY.current = event.nativeEvent.pageY;
        moved.current = false;
        clearLongPress();
        longPressTimer.current = setTimeout(() => {
          moved.current = true;
          actions.current.unlock();
        }, 1500);
      },
      onPanResponderMove: (_event, gesture) => {
        if (Math.abs(gesture.dx) > 14 || Math.abs(gesture.dy) > 14) {
          moved.current = true;
          clearLongPress();
        }
      },
      onPanResponderRelease: (_event, gesture) => {
        clearLongPress();
        const fromTop = startY.current < 140 && gesture.dy > 110 && gesture.dy > Math.abs(gesture.dx);
        if (fromTop) {
          actions.current.unlock();
          return;
        }

        if (gesture.dx <= -72 && Math.abs(gesture.dx) > Math.abs(gesture.dy)) {
          actions.current.onNext();
          return;
        }

        if (gesture.dx >= 72 && Math.abs(gesture.dx) > Math.abs(gesture.dy)) {
          actions.current.onPrevious();
          return;
        }

        if (moved.current) return;

        const now = Date.now();
        if (now - lastTapAt.current < 320) {
          lastTapAt.current = 0;
          actions.current.onToggle();
          return;
        }
        lastTapAt.current = now;
      },
      onPanResponderTerminate: () => {
        clearLongPress();
      },
    })
  ).current;

  return (
    <View
      style={[styles.root, { paddingTop: insets.top + 28, paddingBottom: insets.bottom + 28 }]}
      {...responder.panHandlers}
    >
      <Text style={styles.clock}>{clock}</Text>

      {currentTrack?.artwork ? (
        <Image source={{ uri: currentTrack.artwork }} style={styles.artwork} />
      ) : (
        <View style={[styles.artwork, styles.artworkFallback]}>
          <Ionicons name="musical-notes" size={42} color="#3A3A3A" />
        </View>
      )}

      <Text numberOfLines={2} style={styles.title}>
        {currentTrack?.title ?? 'Nada en reproducción'}
      </Text>
      <Text numberOfLines={1} style={styles.artist}>
        {currentTrack?.artist ?? ''}
      </Text>

      <View style={styles.hints}>
        <Text style={styles.hint}>Izquierda: siguiente · Derecha: anterior</Text>
        <Text style={styles.hint}>Doble toque para pausar o seguir</Text>
        <Text style={styles.hint}>Mantén pulsado, o desliza desde arriba, para salir</Text>
      </View>

      {flash ? (
        <View style={styles.flash} pointerEvents="none">
          <Ionicons
            name={
              flash === 'next'
                ? 'play-skip-forward'
                : flash === 'previous'
                  ? 'play-skip-back'
                  : flash === 'pause'
                    ? 'pause'
                    : 'play'
            }
            size={72}
            color="#FFFFFF"
          />
          <Text style={styles.flashText}>
            {flash === 'next'
              ? 'Siguiente'
              : flash === 'previous'
                ? 'Anterior'
                : flash === 'pause'
                  ? 'Pausa'
                  : 'Reproducir'}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 40,
    elevation: 40,
    backgroundColor: '#000000',
    alignItems: 'center',
    paddingHorizontal: 32,
  },
  clock: {
    color: '#8A8A8A',
    fontSize: 54,
    fontWeight: '200',
    letterSpacing: 1,
  },
  artwork: {
    width: 168,
    height: 168,
    borderRadius: 12,
    marginTop: 36,
    opacity: 0.72,
    backgroundColor: '#111111',
  },
  artworkFallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    color: '#F2F2F2',
    fontSize: 22,
    fontWeight: '700',
    textAlign: 'center',
    marginTop: 28,
  },
  artist: {
    color: '#8A8A8A',
    fontSize: 16,
    textAlign: 'center',
    marginTop: 8,
  },
  hints: {
    marginTop: 'auto',
    alignItems: 'center',
  },
  hint: {
    color: '#5C5C5C',
    fontSize: 13,
    textAlign: 'center',
    marginTop: 6,
  },
  flash: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.35)',
  },
  flashText: {
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: '700',
    marginTop: 12,
  },
});
