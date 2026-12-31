import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useMe } from '../lib/hooks';
import { AiTab } from '../parts/settings/ai';
import { CallsTab } from '../parts/settings/calls';
import { KeysTab } from '../parts/settings/keys';
import { NumbersTab } from '../parts/settings/numbers';
import { TestCallTab } from '../parts/settings/test-call';
import { VoiceTab } from '../parts/settings/voice';
import { Txt } from '../ui/basics';
import { layout, useColors } from '../ui/theme';

const TABS = [
  { title: 'AI receptionist', Show: AiTab },
  { title: 'Voice', Show: VoiceTab },
  { title: 'Calls', Show: CallsTab },
  { title: 'Phone numbers', Show: NumbersTab },
  { title: 'API keys', Show: KeysTab },
];
const TEST = { title: 'Test call', Show: TestCallTab };

export default function SettingsPage() {
  const c = useColors();
  const { can } = useMe();
  const [open, setOpen] = useState(TABS[0].title);
  const tabs = can('settings.manage', 'patients.view', 'patients.view_all') ? [...TABS, TEST] : TABS;
  const { Show } = tabs.find(t => t.title === open) ?? TABS[0];
  return (
    <View style={layout.fill}>
      <View style={[styles.bar, { backgroundColor: c.surface, borderColor: c.line }]}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}>
          {tabs.map(({ title }) => (
            <Pressable
              key={title}
              accessibilityRole="tab"
              accessibilityState={{ selected: title === open }}
              onPress={() => setOpen(title)}
              style={[styles.tab, { borderColor: title === open ? c.accent : 'transparent' }]}
            >
              <Txt size={15} bold color={title === open ? c.accent : c.soft}>
                {title}
              </Txt>
            </Pressable>
          ))}
        </ScrollView>
      </View>
      <Show />
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { borderBottomWidth: 1 },
  tabs: { paddingHorizontal: 8 },
  tab: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 12, borderBottomWidth: 3 },
});
