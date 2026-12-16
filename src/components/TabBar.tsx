import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, layout } from '../theme';
import type { TabKey } from '../types';

interface TabBarProps {
  activeTab: TabKey;
  onChange: (tab: TabKey) => void;
}

const TABS: {
  key: TabKey;
  label: string;
  activeIcon: keyof typeof Ionicons.glyphMap;
  inactiveIcon: keyof typeof Ionicons.glyphMap;
}[] = [
  { key: 'home', label: 'Inicio', activeIcon: 'home', inactiveIcon: 'home-outline' },
  { key: 'search', label: 'Buscar', activeIcon: 'search', inactiveIcon: 'search-outline' },
  {
    key: 'explore',
    label: 'Explorar',
    activeIcon: 'compass',
    inactiveIcon: 'compass-outline',
  },
  {
    key: 'library',
    label: 'Tu Biblioteca',
    activeIcon: 'library',
    inactiveIcon: 'library-outline',
  },
];

export function TabBar({ activeTab, onChange }: TabBarProps) {
  const insets = useSafeAreaInsets();

  return (
    <View
      style={[
        styles.container,
        { paddingBottom: Math.max(insets.bottom, 8) },
      ]}
    >
      {TABS.map((tab) => {
        const isActive = tab.key === activeTab;

        return (
          <Pressable
            key={tab.key}
            onPress={() => onChange(tab.key)}
            style={styles.tab}
            accessibilityRole="tab"
            accessibilityState={{ selected: isActive }}
            accessibilityLabel={tab.label}
          >
            <Ionicons
              name={isActive ? tab.activeIcon : tab.inactiveIcon}
              size={22}
              color={isActive ? colors.text : colors.textSecondary}
            />
            <Text style={[styles.label, isActive && styles.labelActive]}>
              {tab.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: colors.tabBar,
    paddingTop: 8,
    minHeight: layout.tabBarHeight,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255, 255, 255, 0.06)',
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 2,
  },
  label: {
    color: colors.textSecondary,
    fontSize: 9,
    marginTop: 3,
    fontWeight: '500',
    textAlign: 'center',
  },
  labelActive: {
    color: colors.text,
  },
});
