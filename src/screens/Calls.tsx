import { type RouteProp, useRoute } from '@react-navigation/native';
import { useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { REFRESH_MS, useApiList } from '../lib/hooks';
import { CALL_STATUS, CALL_TYPE, options } from '../lib/labels';
import { dayAfter, istIso } from '../lib/time';
import type { Call } from '../lib/types';
import type { Tabs } from '../nav';
import { CallRow, LongList } from '../parts/rows';
import { DateField, SearchBox, Select } from '../ui/fields';

const BY = [
  { value: 'ai', label: 'AI' },
  { value: 'member', label: 'Team' },
];

export default function CallsPage() {
  const { params } = useRoute<RouteProp<Tabs, 'Calls'>>();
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
    { refetchInterval: REFRESH_MS },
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

const styles = StyleSheet.create({ filters: { gap: 8 } });
