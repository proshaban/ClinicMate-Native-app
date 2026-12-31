import { PhoneIncoming, PhoneOutgoing } from 'lucide-react-native';
import type { UseInfiniteQueryResult, InfiniteData } from '@tanstack/react-query';
import type { ReactElement, ReactNode } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import type { Paged } from '../lib/api';
import { useContactName } from '../lib/contacts';
import { CALL_STATUS, clientName, PATIENT_STATUS, QUALITY, showPhone } from '../lib/labels';
import { showDateTime, showDuration } from '../lib/time';
import type { Call, Patient } from '../lib/types';
import { useNav } from '../nav';
import { Badge, Empty, Failed, LabelBadge, Row, Txt, usePull, Wait } from '../ui/basics';
import { layout, useColors } from '../ui/theme';
import { CallBack } from './call-back';

/** The other person's name, or number, or what is known of a hidden one. */
export const callerOf = (c: Call) => (c.client ? clientName(c.client) : c.callerName ?? showPhone(c.type.startsWith('inbound') ? c.from : c.to));

/** The name saved on this phone goes before the clinic's. */
export function useCallerName(c: Call): { name: string; saved: boolean } {
  // Without a client the number is hidden or foreign, and comes without the +
  const other = c.type.startsWith('inbound') ? c.from : c.to;
  const saved = useContactName(c.client ? c.client.phone : `+${other.replace(/\D/g, '')}`);
  return { name: saved ?? callerOf(c), saved: saved !== undefined };
}

export const talkedWith = (c: Call) =>
  c.status === 'missed' || c.status === 'no_answer' ? 'Nobody' : c.handledBy === 'ai' ? 'AI' : c.user?.name ?? 'Former member';

export function CallRow({ call: c }: { call: Call }) {
  const nav = useNav();
  const colors = useColors();
  const Icon = c.type.startsWith('inbound') ? PhoneIncoming : PhoneOutgoing;
  const { name, saved } = useCallerName(c);
  const details = [saved && c.client?.name !== name && c.client?.name, c.patient?.name, talkedWith(c), c.durationSeconds ? showDuration(c.durationSeconds) : null].filter(Boolean).join(' · ');
  return (
    <Row
      title={name}
      note={showDateTime(c.startedAt)}
      lead={<Icon size={18} color={c.status === 'missed' ? colors.bad : colors.soft} />}
      below={
        <>
          <Txt size={14} soft>
            {details}
          </Txt>
          <View style={[layout.wrap, styles.badges]}>
            <LabelBadge of={CALL_STATUS[c.status]} />
            {c.quality && <LabelBadge of={{ ...QUALITY[c.quality], label: `${QUALITY[c.quality].label} quality` }} />}
          </View>
        </>
      }
      action={c.client && <CallBack icon client={c.client} />}
      onPress={() => nav.navigate('Call', { id: c.id })}
    />
  );
}

export function PatientRow({ patient: p, lead }: { patient: Patient; lead?: ReactNode }) {
  const nav = useNav();
  const visit = p.nextDate && [showDateTime(p.nextDate), p.assignedDoctor?.name].filter(Boolean).join(', ');
  return (
    <Row
      title={p.name}
      note={[showPhone(p.phone), p.assignedTo.type === 'ai' ? 'AI' : p.assignedTo.name].join(' · ')}
      lead={lead}
      below={
        <>
          {(visit || p.problem) && (
            <Txt size={14} soft numberOfLines={2}>
              {visit || p.problem}
            </Txt>
          )}
          <View style={[layout.wrap, styles.badges]}>
            <LabelBadge of={PATIENT_STATUS[p.status]} />
            {p.emergencyCase && <Badge tone="bad">Emergency</Badge>}
          </View>
        </>
      }
      onPress={() => nav.navigate('Patient', { id: p.id })}
    />
  );
}

/** A list that loads more as one scrolls. */
export function LongList<T extends { id: string }>({ query, row, empty, head }: {
  query: UseInfiniteQueryResult<InfiniteData<Paged<T>>>;
  row: (item: T) => ReactElement;
  empty: string;
  head: ReactElement;
}) {
  const c = useColors();
  const [pulling, pull] = usePull(query.refetch);
  // An item can move to the next page while one scrolls: shown once
  const items = [...new Map((query.data?.pages ?? []).flatMap(p => p.data).map(item => [item.id, item])).values()];
  return (
    <FlatList
      style={{ backgroundColor: c.page }}
      data={items}
      keyExtractor={item => item.id}
      renderItem={({ item }) => <View style={{ backgroundColor: c.surface }}>{row(item)}</View>}
      ListHeaderComponent={<View style={styles.head}>{head}</View>}
      ListEmptyComponent={
        <View style={styles.pad}>
          {query.isError ? <Failed error={query.error} retry={() => void query.refetch()} /> : query.isPending ? <Wait /> : <Empty>{empty}</Empty>}
        </View>
      }
      ListFooterComponent={query.isFetchingNextPage ? <ActivityIndicator color={c.accent} style={styles.pad} /> : <View style={styles.pad} />}
      onEndReached={() => {
        if (query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage();
      }}
      keyboardShouldPersistTaps="handled"
      refreshControl={<RefreshControl refreshing={pulling} onRefresh={pull} colors={[c.accent]} progressBackgroundColor={c.surface} />}
    />
  );
}

const styles = StyleSheet.create({
  badges: { gap: 6, marginTop: 4 },
  head: { padding: 16, gap: 12 },
  pad: { padding: 16 },
});
