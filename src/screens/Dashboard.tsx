import { StyleSheet, View } from 'react-native';
import { useContactName } from '../lib/contacts';
import { REFRESH_MS, useApi, useMe } from '../lib/hooks';
import { PATIENT_STATUS, showPhone } from '../lib/labels';
import { istParts, showLongDay, showTime } from '../lib/time';
import type { Dashboard, PatientStatus } from '../lib/types';
import { useNav } from '../nav';
import { CallBack } from '../parts/call-back';
import { PatientRow } from '../parts/rows';
import { Empty, Loaded, LabelBadge, Row, Rows, Screen, Section, Txt } from '../ui/basics';
import { useColors } from '../ui/theme';
import { Pressable } from 'react-native';

export default function DashboardPage() {
  const { can } = useMe();
  const may = can('dashboard.view');
  const dashboard = useApi<Dashboard>('/api/dashboard', { enabled: may, refetchInterval: REFRESH_MS });
  return (
    <Screen onRefresh={may ? dashboard.refetch : undefined}>
      <Txt soft>{showLongDay(new Date().toISOString())}</Txt>
      {may ? <Loaded query={dashboard}>{d => <Overview d={d} />}</Loaded> : <Empty>Choose a page below.</Empty>}
    </Screen>
  );
}

function Figure({ label, value, alert, note, onPress }: { label: string; value: number; alert?: boolean; note?: string; onPress?: () => void }) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      disabled={!onPress}
      onPress={onPress}
      android_ripple={{ color: c.raised }}
      style={[styles.figure, { backgroundColor: c.surface, borderColor: c.line }]}
    >
      <Txt size={14} soft>
        {label}
      </Txt>
      <Txt size={28} bold color={alert && value ? c.bad : undefined}>
        {value}
      </Txt>
      {note && (
        <Txt size={13} soft>
          {note}
        </Txt>
      )}
    </Pressable>
  );
}

const sum = (counts: Partial<Record<string, number>>) => Object.values(counts).reduce<number>((a, b) => a + (b ?? 0), 0);

function Overview({ d }: { d: Dashboard }) {
  const { can } = useMe();
  const nav = useNav();
  const seesCalls = can('calls.view');
  const seesPatients = can('patients.view');
  const today = istParts().date;
  const calls = (status?: 'missed') => (seesCalls ? () => nav.navigate('Tabs', { screen: 'Calls', params: { from: today, status } }) : undefined);
  const statuses = Object.keys(PATIENT_STATUS) as PatientStatus[];
  return (
    <>
      <View style={styles.figures}>
        <Figure label="Calls today" value={sum(d.callsToday.byStatus)} note={d.callsToday.live ? `${d.callsToday.live} on the line now` : undefined} onPress={calls()} />
        <Figure label="Missed today" alert value={d.callsToday.byStatus.missed ?? 0} onPress={calls('missed')} />
        <Figure label="Visits today" value={d.visitsToday.length} />
        <Figure
          label="Visits past their date"
          value={d.overdueVisits}
          onPress={seesPatients ? () => nav.navigate('Tabs', { screen: 'Patients', params: { when: 'overdue' } }) : undefined}
        />
      </View>
      {d.emergencies.length > 0 && (
        <Section title="Emergencies">
          <Rows>
            {d.emergencies.map(p => (
              <PatientRow key={p.id} patient={p} />
            ))}
          </Rows>
        </Section>
      )}
      <Section title="Visits today">
        {d.visitsToday.length ? (
          <Rows>
            {d.visitsToday.map(p => (
              <PatientRow key={p.id} patient={p} />
            ))}
          </Rows>
        ) : (
          <Empty>No visits today.</Empty>
        )}
      </Section>
      {seesCalls && (
        <Section title="Missed calls">
          {d.missedToday.length ? (
            <Rows>
              {d.missedToday.map(c => (
                <MissedRow key={c.id} call={c} />
              ))}
            </Rows>
          ) : (
            <Empty>No missed calls today.</Empty>
          )}
        </Section>
      )}
      <Section title="Patients">
        <Rows>
          {statuses.map(s => (
            <Row
              key={s}
              title={String(d.patientsByStatus[s] ?? 0)}
              right={<LabelBadge of={PATIENT_STATUS[s]} />}
              onPress={seesPatients ? () => nav.navigate('Tabs', { screen: 'Patients', params: { status: s } }) : undefined}
            />
          ))}
        </Rows>
      </Section>
    </>
  );
}

function MissedRow({ call: c }: { call: Dashboard['missedToday'][number] }) {
  const { can } = useMe();
  const nav = useNav();
  const saved = useContactName(c.client?.phone);
  return (
    <Row
      title={saved ?? c.client?.name ?? showPhone(c.from)}
      note={showTime(c.startedAt)}
      action={c.client && <CallBack icon client={c.client} />}
      onPress={() => (c.client && can('clients.view') ? nav.navigate('Client', { id: c.client.id }) : nav.navigate('Call', { id: c.id }))}
    />
  );
}

const styles = StyleSheet.create({
  figures: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  figure: { flexBasis: '45%', flexGrow: 1, borderWidth: 1, borderRadius: 12, padding: 14, gap: 2, overflow: 'hidden' },
});
