import { StyleSheet, useColorScheme } from 'react-native';

/** The portal's colours, light or dark as the phone is set. */
const light = {
  page: '#f3f7f7', surface: '#ffffff', raised: '#eaf1f1', line: '#d6e1e1', ink: '#12292b', soft: '#546b6d',
  accent: '#0b7a75', accentStrong: '#075e5a', accentTint: '#dcf1ee', onAccent: '#ffffff',
  good: '#1a7a42', goodTint: '#dff3e6', warn: '#935500', warnTint: '#fdeecf', bad: '#b42318', badTint: '#fde5e2',
};
export type Colors = typeof light;
const dark: Colors = {
  page: '#0d1717', surface: '#142121', raised: '#1d2e2e', line: '#2b4040', ink: '#e4efee', soft: '#9bb2b1',
  accent: '#3fbfb3', accentStrong: '#6ad6cb', accentTint: '#143b38', onAccent: '#04211f',
  good: '#6fd294', goodTint: '#16382a', warn: '#f0b95b', warnTint: '#3c2d10', bad: '#ff9086', badTint: '#451d1a',
};

export const useDark = () => useColorScheme() === 'dark';
export const useColors = () => (useDark() ? dark : light);

export type Tone = 'plain' | 'accent' | 'good' | 'warn' | 'bad';
export const tone = (c: Colors, t: Tone): { back: string; text: string } =>
  ({
    plain: { back: c.raised, text: c.soft },
    accent: { back: c.accentTint, text: c.accentStrong },
    good: { back: c.goodTint, text: c.good },
    warn: { back: c.warnTint, text: c.warn },
    bad: { back: c.badTint, text: c.bad },
  })[t];

export const layout = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  fill: { flex: 1 },
  gap: { gap: 12 },
  wide: { gap: 24 },
});
