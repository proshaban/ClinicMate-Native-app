import { type RouteProp, useRoute } from '@react-navigation/native';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { askForContacts } from '../lib/contacts';
import { REFRESH_MS, useApiList, useMe } from '../lib/hooks';
import { CALL_STATUS, CALL_TYPE, options } from '../lib/labels';
import { dayAfter, istIso } from '../lib/time';
import type { Call } from '../lib/types';
import type { Tabs } from '../nav';
import { CallRow, LongList } from '../parts/rows';
import { Txt } from '../ui/basics';
import { DateField, SearchBox, Select } from '../ui/fields';
import { layout, useColors } from '../ui/theme';
import { Dialer } from './Dialer';

const BY = [
  { value: 'ai', label: 'AI' },
  { value: 'member', label: 'Team' },
];

const TABS = { history: 'History', dialer: 'Dialer' };
type TabName = keyof typeof TABS;

export default function CallsPage() {
  const c = useColors();
  const { can } = useMe();
  const { params } = useRoute<RouteProp<Tabs, 'Calls'>>();
  const [tab, setTab] = useState<TabName>('history');
  // For the names in the history and in the dialer
  useEffect(() => void askForContacts().catch(() => {}), []);
  // Coming from a figure on the dashboard
  const [seen, setSeen] = useState<typeof params>();
  if (params !== seen) {
    setSeen(params);
    setTab('history');
  }
  if (!can('calls.make')) return <History params={params} shown />;
  if (!can('calls.view')) return <Dialer shown />;
  return (
    <View style={layout.fill}>
      <View accessibilityRole="tablist" style={[layout.row, { backgroundColor: c.surface }]}>
        {(Object.keys(TABS) as TabName[]).map(name => (
          <Pressable
            key={name}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === name }}
            onPress={() => setTab(name)}
            android_ripple={{ color: c.raised }}
            style={[layout.fill, styles.tab, { borderColor: tab === name ? c.accent : c.line }]}
          >
            <Txt bold color={tab === name ? c.accent : c.soft}>
              {TABS[name]}
            </Txt>
          </Pressable>
        ))}
      </View>
      {/* Both stay, so that filters and a half-typed number are not lost */}
      <View style={tab === 'history' ? layout.fill : styles.hidden}>
        <History params={params} shown={tab === 'history'} />
      </View>
      <View style={tab === 'dialer' ? layout.fill : styles.hidden}>
        <Dialer shown={tab === 'dialer'} />
      </View>
    </View>
  );
}

function History({ params, shown }: { params: Tabs['Calls']; shown: boolean }) {
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [type, setType] = useState('');
  const [handledBy, setHandledBy] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  // Coming from a figure on the dashboard
  const [seen, setSeen] = useState<typeof params>();
  if (params !== seen) {
    setSeen(params);
    setStatus(params?.status ?? '');
    setFrom(params?.from ?? '');
    setTo('');
  }

  const calls = useApiList<Call>(
    '/api/calls',
    { q, status, type, handledBy, from: from && istIso(from, '00:00'), to: to && dayAfter(to) },
    { refetchInterval: shown ? REFRESH_MS : undefined },
  );
  return (
    <LongList
      query={calls}
      empty="No calls found."
      row={c => <CallRow call={c} />}
      head={
        <>
          <SearchBox placeholder="Search client or phone" onSearch={setQ} />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
            <Select filter label="Result" empty="Any result" options={options(CALL_STATUS)} value={status} onChange={setStatus} />
            <Select filter label="Type" empty="Any type" options={options(CALL_TYPE)} value={type} onChange={setType} />
            <Select filter label="Talked with" empty="AI and team" options={BY} value={handledBy} onChange={setHandledBy} />
            <DateField bare clear label="From date" value={from} onChange={setFrom} />
            <DateField bare clear label="To date" value={to} onChange={setTo} />
          </ScrollView>
        </>
      }
    />
  );
}

const styles = StyleSheet.create({
  tab: { height: 48, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 2 },
  hidden: { display: 'none' },
  filters: { gap: 8 },
});
