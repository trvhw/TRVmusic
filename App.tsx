import { StatusBar } from 'expo-status-bar';
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AddToPlaylistSheet } from './src/components/AddToPlaylistSheet';
import { AppSplash } from './src/components/AppSplash';
import { MiniPlayer } from './src/components/MiniPlayer';
import { PlaybackErrorBanner } from './src/components/PlaybackErrorBanner';
import { PlayerModal } from './src/components/PlayerModal';
import { TabBar } from './src/components/TabBar';
import { PlaybackProvider } from './src/player/PlaybackProvider';
import { ExploreScreen } from './src/screens/ExploreScreen';
import { HomeScreen } from './src/screens/HomeScreen';
import { LibraryScreen } from './src/screens/LibraryScreen';
import { SearchScreen } from './src/screens/SearchScreen';
import { colors } from './src/theme';
import type { TabKey } from './src/types';

function Shell() {
  const [tab, setTab] = useState<TabKey>('home');
  const [playerVisible, setPlayerVisible] = useState(false);

  return (
    <View style={styles.root}>
      <StatusBar style="light" />

      <View style={styles.content}>
        <View
          style={[styles.screen, tab !== 'home' && styles.hidden]}
          pointerEvents={tab === 'home' ? 'auto' : 'none'}
        >
          <HomeScreen />
        </View>
        <View
          style={[styles.screen, tab !== 'search' && styles.hidden]}
          pointerEvents={tab === 'search' ? 'auto' : 'none'}
        >
          <SearchScreen />
        </View>
        <View
          style={[styles.screen, tab !== 'explore' && styles.hidden]}
          pointerEvents={tab === 'explore' ? 'auto' : 'none'}
        >
          <ExploreScreen />
        </View>
        <View
          style={[styles.screen, tab !== 'library' && styles.hidden]}
          pointerEvents={tab === 'library' ? 'auto' : 'none'}
        >
          <LibraryScreen />
        </View>
      </View>

      <View style={styles.bottom}>
        <PlaybackErrorBanner />
        <MiniPlayer onExpand={() => setPlayerVisible(true)} />
        <TabBar activeTab={tab} onChange={setTab} />
      </View>

      <PlayerModal
        visible={playerVisible}
        onClose={() => setPlayerVisible(false)}
      />

      <AddToPlaylistSheet />

      <AppSplash />
    </View>
  );
}

export default function App() {
  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <PlaybackProvider>
          <Shell />
        </PlaybackProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    flex: 1,
  },
  screen: {
    ...StyleSheet.absoluteFillObject,
  },
  hidden: {
    display: 'none',
  },
  bottom: {
    backgroundColor: colors.tabBar,
  },
});
