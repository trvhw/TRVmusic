import React, { useMemo, useRef, useState } from 'react';
import {
  PanResponder,
  StyleSheet,
  View,
  type GestureResponderEvent,
} from 'react-native';

import { colors, radius } from '../theme';

interface ProgressBarProps {
  position: number;
  duration: number;
  buffered?: number;
  onSeek: (seconds: number) => void;
  height?: number;
  showThumb?: boolean;
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }

  return Math.min(1, Math.max(0, value));
}

export function ProgressBar({
  position,
  duration,
  buffered = 0,
  onSeek,
  height = 4,
  showThumb = true,
}: ProgressBarProps) {
  const [width, setWidth] = useState(0);
  const [dragValue, setDragValue] = useState<number | null>(null);

  const widthRef = useRef(0);
  const originRef = useRef(0);
  const durationRef = useRef(duration);
  const onSeekRef = useRef(onSeek);

  durationRef.current = duration;
  onSeekRef.current = onSeek;

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (event: GestureResponderEvent) => {
          const { pageX, locationX } = event.nativeEvent;
          originRef.current = pageX - locationX;

          if (widthRef.current > 0) {
            setDragValue(clamp01(locationX / widthRef.current));
          }
        },
        onPanResponderMove: (event: GestureResponderEvent) => {
          if (widthRef.current <= 0) {
            return;
          }

          const x = event.nativeEvent.pageX - originRef.current;
          setDragValue(clamp01(x / widthRef.current));
        },
        onPanResponderRelease: () => {
          setDragValue((current) => {
            if (current != null) {
              onSeekRef.current(current * durationRef.current);
            }

            return null;
          });
        },
        onPanResponderTerminate: () => setDragValue(null),
      }),
    []
  );

  const progress = dragValue ?? (duration > 0 ? clamp01(position / duration) : 0);
  const bufferedRatio = duration > 0 ? clamp01(buffered / duration) : 0;
  const thumbLeft = Math.max(0, progress * width - 7);

  return (
    <View
      style={styles.hitArea}
      onLayout={(event) => {
        const nextWidth = event.nativeEvent.layout.width;
        widthRef.current = nextWidth;
        setWidth(nextWidth);
      }}
      {...panResponder.panHandlers}
      accessibilityRole="adjustable"
      accessibilityLabel="Progreso de la canción"
      accessibilityValue={{ min: 0, max: Math.round(duration), now: Math.round(dragValue != null ? dragValue * duration : position) }}
    >
      <View style={[styles.track, { height, borderRadius: height }]}>
        <View
          style={[
            styles.buffered,
            { width: `${bufferedRatio * 100}%`, borderRadius: height },
          ]}
        />
        <View
          style={[
            styles.fill,
            { width: `${progress * 100}%`, borderRadius: height },
          ]}
        />
      </View>

      {showThumb && width > 0 ? (
        <View
          pointerEvents="none"
          style={[
            styles.thumb,
            {
              left: thumbLeft,
              opacity: dragValue != null ? 1 : 0.9,
              transform: [{ scale: dragValue != null ? 1.25 : 1 }],
            },
          ]}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  hitArea: {
    height: 28,
    justifyContent: 'center',
    marginVertical: 4,
  },
  track: {
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    overflow: 'hidden',
    width: '100%',
  },
  buffered: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
  },
  fill: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: colors.text,
  },
  thumb: {
    position: 'absolute',
    width: 14,
    height: 14,
    borderRadius: radius.pill,
    backgroundColor: colors.text,
    top: 7,
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
});
