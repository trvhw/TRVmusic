import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Image,
  StyleSheet,
  Text,
} from 'react-native';

import { usePlayback } from '../player/PlaybackProvider';
import { colors } from '../theme';

const LOGO = require('../../assets/splash-icon.png');

/**
 * Branded loading screen shown while the player boots. It fades out once the
 * native player is ready (or after a few seconds, so it can never trap the UI).
 */
export function AppSplash() {
  const { ready } = usePlayback();
  const [hidden, setHidden] = useState(false);
  const [minimumElapsed, setMinimumElapsed] = useState(false);
  const opacity = useRef(new Animated.Value(1)).current;
  const logoScale = useRef(new Animated.Value(0.9)).current;

  useEffect(() => {
    Animated.spring(logoScale, {
      toValue: 1,
      friction: 6,
      tension: 55,
      useNativeDriver: true,
    }).start();
  }, [logoScale]);

  // Give the branded screen a minimum on-screen time so it never just flickers.
  useEffect(() => {
    const timer = setTimeout(() => setMinimumElapsed(true), 900);

    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!ready || !minimumElapsed) {
      return;
    }

    const timer = setTimeout(() => {
      Animated.timing(opacity, {
        toValue: 0,
        duration: 340,
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (finished) {
          setHidden(true);
        }
      });
    }, 220);

    return () => clearTimeout(timer);
  }, [ready, minimumElapsed, opacity]);

  // Safety net: hide the splash even if the player never reports ready.
  useEffect(() => {
    const timer = setTimeout(() => {
      Animated.timing(opacity, {
        toValue: 0,
        duration: 340,
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (finished) {
          setHidden(true);
        }
      });
    }, 4500);

    return () => clearTimeout(timer);
  }, [opacity]);

  if (hidden) {
    return null;
  }

  return (
    <Animated.View style={[styles.container, { opacity }]}>
      <Animated.View style={{ transform: [{ scale: logoScale }] }}>
        <Image source={LOGO} style={styles.logo} />
      </Animated.View>

      <Text style={styles.title}>TRVmusic</Text>
      <Text style={styles.subtitle}>Tu música, a tu manera</Text>

      <ActivityIndicator
        color={colors.accent}
        size="small"
        style={styles.spinner}
      />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 100,
  },
  logo: {
    width: 168,
    height: 168,
    borderRadius: 34,
  },
  title: {
    color: colors.text,
    fontSize: 26,
    fontWeight: '800',
    letterSpacing: 0.4,
    marginTop: 24,
  },
  subtitle: {
    color: colors.textSecondary,
    fontSize: 13,
    marginTop: 8,
  },
  spinner: {
    marginTop: 28,
  },
});
