import { type ReactNode, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '../../lib/api';
import { useAction, useMe } from '../../lib/hooks';
import { Btn, Screen, Section, Txt } from '../../ui/basics';
import { layout, useColors } from '../../ui/theme';

/**
 * A page of settings that is saved as a whole. Without the permission to change
 * settings, everything can be read but nothing changed.
 */
export function SettingsForm<T extends object>({ path, saved, defaults, children }: {
  path: string;
  saved: T;
  defaults?: T;
  children: (value: T, change: (part: Partial<T>) => void) => ReactNode;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { can } = useMe();
  // Only what was changed, so that values saved by someone else still come through
  const [changes, setChanges] = useState<Partial<T>>({});
  const value = { ...saved, ...changes };
  const dirty = JSON.stringify(value) !== JSON.stringify(saved);
  const save = useAction(() => api('PATCH', path, changes), { success: 'Settings saved', onDone: () => setChanges({}) });
  const may = can('settings.manage');
  return (
    <Screen
      foot={
        may &&
        dirty && (
          <View style={[layout.row, styles.foot, { backgroundColor: c.surface, borderColor: c.line, paddingBottom: insets.bottom + 12 }]}>
            <Btn fill title="Discard" disabled={save.isPending} onPress={() => setChanges({})} />
            <Btn fill kind="primary" title={save.isPending ? 'Saving…' : 'Save changes'} disabled={save.isPending} onPress={() => save.mutate()} />
          </View>
        )
      }
    >
      <Txt soft>{may ? 'Changes apply from the next call.' : 'Only people who may change settings can edit this.'}</Txt>
      <View pointerEvents={may && !save.isPending ? 'auto' : 'none'} style={layout.wide}>
        {children(value, part => setChanges(before => ({ ...before, ...part })))}
      </View>
      {may && defaults && <Btn kind="ghost" title="Fill in the defaults" onPress={() => setChanges(defaults)} />}
    </Screen>
  );
}

export const Group = ({ title, note, children }: { title: string; note?: string; children: ReactNode }) => (
  <Section title={title}>
    {note && <Txt soft>{note}</Txt>}
    <View style={styles.group}>{children}</View>
  </Section>
);

const styles = StyleSheet.create({
  foot: { gap: 12, paddingHorizontal: 16, paddingTop: 12, borderTopWidth: 1 },
  group: { gap: 16 },
});
