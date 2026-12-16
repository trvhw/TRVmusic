export const colors = {
  background: '#121212',
  surface: '#181818',
  elevated: '#242424',
  card: '#282828',
  cardPressed: '#333333',
  accent: '#1DB954',
  accentDark: '#14833B',
  text: '#FFFFFF',
  textSecondary: '#B3B3B3',
  textMuted: '#7A7A7A',
  border: '#2C2C2C',
  danger: '#F15E6C',
  overlay: 'rgba(0, 0, 0, 0.55)',
  tabBar: '#0A0A0A',
} as const;

export const layout = {
  screenPadding: 20,
  tabBarHeight: 58,
  miniPlayerHeight: 62,
  miniPlayerMargin: 8,
  rowHeight: 64,
} as const;

export const radius = {
  sm: 4,
  md: 8,
  lg: 12,
  pill: 999,
} as const;

export const gradients = {
  home: ['#1F4D33', '#121212'] as const,
  player: ['#2A2A2A', '#121212'] as const,
  accent: ['#1DB954', '#0B6B31'] as const,
};
