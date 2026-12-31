import type { UseQueryResult } from '@tanstack/react-query';
import type { LucideIcon } from 'lucide-react-native';
import { ChevronRight } from 'lucide-react-native';
import { type ReactNode, useCallback, useState } from 'react';
import {
  ActivityIndicator, Alert, KeyboardAvoidingView, Pressable, RefreshControl, ScrollView, StyleSheet, Text, type TextProps, View, type ViewProps,
} from 'react-native';
import { layout, type Tone, tone, useColors } from './theme';

/** The pieces every screen is put together from. */

type TxtProps = TextProps & { size?: number; soft?: boolean; bold?: boolean; color?: string };
export function Txt({ size = 16, soft, bold, color, style, ...props }: TxtProps) {
  const c = useColors();
  return <Text {...props} style={[{ fontSize: size, color: color ?? (soft ? c.soft : c.ink), fontWeight: bold ? '600' : '400' }, style]} />;
}

type BtnProps = {
  title: string;
  onPress: () => void;
  icon?: LucideIcon;
  kind?: 'primary' | 'plain' | 'danger' | 'ghost';
  small?: boolean;
  disabled?: boolean;
  fill?: boolean;
};
export function Btn({ title, onPress, icon: Icon, kind = 'plain', small, disabled, fill }: BtnProps) {
  const c = useColors();
  const text = { primary: c.onAccent, plain: c.ink, danger: c.bad, ghost: c.accent }[kind];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: Boolean(disabled) }}
      disabled={disabled}
      onPress={onPress}
      android_ripple={{ color: c.line }}
      style={[
        styles.btn,
        small ? styles.btnSmall : styles.btnBig,
        fill && layout.fill,
        {
          backgroundColor: kind === 'primary' ? c.accent : kind === 'ghost' ? 'transparent' : c.surface,
          borderColor: kind === 'primary' ? c.accent : kind === 'ghost' ? 'transparent' : c.line,
          opacity: disabled ? 0.5 : 1,
        },
      ]}
    >
      {Icon && <Icon size={18} color={text} />}
      <Txt size={small ? 14 : 16} bold color={text}>
        {title}
      </Txt>
    </Pressable>
  );
}

type IconBtnProps = { label: string; icon: LucideIcon; onPress: () => void; color?: string; accent?: boolean; disabled?: boolean };
export function IconBtn({ label, icon: Icon, onPress, color, accent, disabled }: IconBtnProps) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: Boolean(disabled) }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={4}
      android_ripple={{ color: c.line, borderless: true }}
      style={[styles.icon, disabled && styles.off]}
    >
      <Icon size={20} color={color ?? (accent ? c.accent : c.soft)} />
    </Pressable>
  );
}

export function Badge({ children, tone: t = 'plain' }: { children: string; tone?: Tone }) {
  const { back, text } = tone(useColors(), t);
  return (
    <View style={[styles.badge, { backgroundColor: back }]}>
      <Txt size={13} bold color={text}>
        {children}
      </Txt>
    </View>
  );
}
export const LabelBadge = ({ of }: { of: { label: string; tone: Tone } }) => <Badge tone={of.tone}>{of.label}</Badge>;

export function Card({ style, ...props }: ViewProps) {
  const c = useColors();
  return <View {...props} style={[styles.card, { backgroundColor: c.surface, borderColor: c.line }, style]} />;
}

/** Rows under each other in one card. */
export function Rows({ children }: { children: ReactNode }) {
  const c = useColors();
  return <View style={[styles.card, styles.rows, { backgroundColor: c.surface, borderColor: c.line }]}>{children}</View>;
}
/** `action`: a button of its own beside what `onPress` opens. */
type RowProps = { title: string; note?: string | null; lead?: ReactNode; right?: ReactNode; below?: ReactNode; action?: ReactNode; onPress?: () => void };
export function Row({ title, note, lead, right, below, action, onPress }: RowProps) {
  const c = useColors();
  const row = (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      onPress={onPress}
      disabled={!onPress}
      android_ripple={{ color: c.raised }}
      style={[styles.item, action ? layout.fill : [styles.line, { borderColor: c.line }]]}
    >
      {lead}
      <View style={styles.itemText}>
        <Txt bold>{title}</Txt>
        {note ? (
          <Txt size={14} soft>
            {note}
          </Txt>
        ) : null}
        {below}
      </View>
      {right}
      {onPress && !action && <ChevronRight size={18} color={c.soft} />}
    </Pressable>
  );
  if (!action) return row;
  return (
    <View style={[layout.row, styles.line, styles.withAction, { borderColor: c.line }]}>
      {row}
      {action}
    </View>
  );
}

export function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <View style={[layout.between, styles.sectionHead]}>
        <Txt size={18} bold style={layout.fill}>
          {title}
        </Txt>
        {action}
      </View>
      {children}
    </View>
  );
}

export function Empty({ children, action }: { children: string; action?: ReactNode }) {
  const c = useColors();
  return (
    <View style={[styles.empty, { borderColor: c.line }]}>
      <Txt soft style={styles.center}>
        {children}
      </Txt>
      {action}
    </View>
  );
}

export function Facts({ items }: { items: [label: string, value: ReactNode][] }) {
  return (
    <View style={styles.facts}>
      {items.map(([label, value]) => (
        <View key={label} style={styles.fact}>
          <Txt soft style={styles.factLabel}>
            {label}
          </Txt>
          <View style={layout.fill}>{typeof value === 'object' && value !== null ? value : <Txt>{value === null || value === undefined || value === '' ? '—' : value}</Txt>}</View>
        </View>
      ))}
    </View>
  );
}

export const Wait = () => <ActivityIndicator color={useColors().accent} style={styles.wait} />;

export const Failed = ({ error, retry }: { error: Error; retry: () => void }) => (
  <Empty action={<Btn title="Try again" onPress={retry} />}>{error.message}</Empty>
);

/** Waits for a request, or says why it failed. */
export function Loaded<T>({ query, children }: { query: UseQueryResult<T>; children: (data: T) => ReactNode }) {
  if (query.data !== undefined) return children(query.data);
  if (query.isError) return <Failed error={query.error} retry={() => void query.refetch()} />;
  return <Wait />;
}

/** The body of a screen; pulling it down fetches again. */
export function Screen({ children, onRefresh, foot }: { children: ReactNode; onRefresh?: () => Promise<unknown>; foot?: ReactNode }) {
  const c = useColors();
  const [pulling, pull] = usePull(onRefresh);
  return (
    <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={90} style={[layout.fill, { backgroundColor: c.page }]}>
      <ScrollView
        contentContainerStyle={styles.screen}
        keyboardShouldPersistTaps="handled"
        refreshControl={onRefresh && <RefreshControl refreshing={pulling} onRefresh={pull} colors={[c.accent]} progressBackgroundColor={c.surface} />}
      >
        {children}
      </ScrollView>
      {foot}
    </KeyboardAvoidingView>
  );
}

/** Shows the circle only for a pull, not for every fetch in the background. */
export function usePull(refresh?: () => Promise<unknown>): [boolean, () => void] {
  const [pulling, setPulling] = useState(false);
  const pull = useCallback(() => {
    setPulling(true);
    refresh?.().finally(() => setPulling(false));
  }, [refresh]);
  return [pulling, pull];
}

/** Asks before something that can't be undone, or that reaches other people. */
export const ask = (title: string, text: string, yes: string, onYes: () => void, danger = false) =>
  Alert.alert(title, text, [
    { text: 'Cancel', style: 'cancel' },
    { text: yes, style: danger ? 'destructive' : 'default', onPress: onYes },
  ]);

const styles = StyleSheet.create({
  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderWidth: 1, borderRadius: 10, overflow: 'hidden' },
  btnBig: { minHeight: 46, paddingHorizontal: 16 },
  btnSmall: { minHeight: 36, paddingHorizontal: 12 },
  icon: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  off: { opacity: 0.4 },
  badge: { alignSelf: 'flex-start', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 2 },
  card: { borderWidth: 1, borderRadius: 12, padding: 16 },
  rows: { padding: 0, overflow: 'hidden' },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  line: { borderBottomWidth: StyleSheet.hairlineWidth },
  withAction: { paddingRight: 8 },
  itemText: { flex: 1, gap: 2 },
  section: { gap: 8 },
  sectionHead: { minHeight: 36 },
  empty: { borderWidth: 1, borderStyle: 'dashed', borderRadius: 12, padding: 24, gap: 12, alignItems: 'center' },
  center: { textAlign: 'center' },
  facts: { gap: 8 },
  fact: { flexDirection: 'row', gap: 12 },
  factLabel: { width: 110 },
  wait: { padding: 32 },
  screen: { padding: 16, paddingBottom: 48, gap: 20 },
});
