import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useMe } from '../lib/hooks';
import { goOffline, goOnline, openCallScreen, readSetup, useCalls } from '../lib/native';
import { useNav } from '../nav';
import { ask, Txt } from '../ui/basics';
import { layout, useColors } from '../ui/theme';

const TEXT = { offline: 'Offline', connecting: 'Connecting…', online: 'Online', reconnecting: 'Reconnecting…' };

export function OnlineSwitch() {
  const c = useColors();
  const { can } = useMe();
  const { status, call } = useCalls();
  const nav = useNav();
  if (!can('calls.make')) return null;
  const on = status !== 'offline';

  async function toggle() {
    if (on) {
      if (call) ask('Go offline?', 'This ends your call.', 'Go offline', goOffline, true);
      else goOffline();
      return;
    }
    await goOnline();
    const { notifications, fullScreen, battery } = await readSetup();
    if (!notifications || !fullScreen || !battery) nav.navigate('Phone');
  }
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: on }}
      accessibilityLabel="Take calls on this phone"
      onPress={() => void toggle()}
      style={[layout.row, styles.pill, { borderColor: c.line, backgroundColor: c.surface }]}
    >
      <View style={[styles.dot, { backgroundColor: status === 'online' ? c.good : on ? c.warn : c.soft }]} />
      <Txt size={14} bold>
        {TEXT[status]}
      </Txt>
    </Pressable>
  );
}

/** The way back to a call that goes on behind the pages. */
export function CallBar() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { call, rings } = useCalls();
  if (!call && !rings.length) return null;
  return (
    <Pressable accessibilityRole="button" onPress={openCallScreen} style={[layout.row, styles.bar, { backgroundColor: c.accent, bottom: insets.bottom + 72 }]}>
      <Txt bold color={c.onAccent} numberOfLines={1} style={styles.barText}>
        {call ? call.title : `${rings[0]} is calling`}
      </Txt>
      <Txt color={c.onAccent}>{call?.connected ? <Timer key={call.title} from={call.seconds} /> : call ? (call.ringing ? 'Ringing…' : 'Calling…') : 'Open'}</Txt>
    </Pressable>
  );
}

function Timer({ from }: { from: number }) {
  const [start] = useState(() => Date.now() - from * 1000);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const s = Math.max(0, Math.floor((now - start) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

const styles = StyleSheet.create({
  pill: { gap: 8, borderWidth: 1, borderRadius: 18, height: 36, paddingHorizontal: 12, marginRight: 8 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  bar: { position: 'absolute', right: 16, maxWidth: '80%', gap: 12, borderRadius: 26, height: 52, paddingHorizontal: 20, elevation: 6 },
  barText: { flexShrink: 1 },
});
