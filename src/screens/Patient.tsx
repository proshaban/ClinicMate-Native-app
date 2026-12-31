import { Bot, Pencil, Phone, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { api } from '../lib/api';
import { useAction, useApi, useApiList, useMe } from '../lib/hooks';
import { clientName, PATIENT_STATUS, RELATION, showPhone } from '../lib/labels';
import { dial, goOnline, useCalls } from '../lib/native';
import { showDateTime } from '../lib/time';
import type { Call, PatientProfile } from '../lib/types';
import { useNav, useParams } from '../nav';
import { assigneeValue, PatientForm, toAssignee, useAssignees } from '../parts/patient-form';
import { CallRow } from '../parts/rows';
import { PatientSummaries } from '../parts/summaries';
import { ask, Badge, Btn, Card, Empty, Facts, LabelBadge, Loaded, Rows, Screen, Section, Txt } from '../ui/basics';
import { Select } from '../ui/fields';
import { layout } from '../ui/theme';

export default function PatientPage() {
  const { id } = useParams<'Patient'>();
  const patient = useApi<PatientProfile>(`/api/patients/${id}`);
  return <Screen onRefresh={patient.refetch}><Loaded query={patient}>{p => <Profile patient={p} />}</Loaded></Screen>;
}

function Profile({ patient: p }: { patient: PatientProfile }) {
  const { can, me } = useMe();
  const nav = useNav();
  const { status, call } = useCalls();
  const [editing, setEditing] = useState(false);
  const callNow = useAction(() => api('POST', `/api/patients/${p.id}/call`), { success: 'The AI is calling now' });
  const remove = useAction(() => api('DELETE', `/api/patients/${p.id}`), { success: 'Patient deleted', onDone: () => nav.goBack() });
  const phone = showPhone(p.phone);

  const callMyself = () => {
    if (status === 'online') ask(`Call ${p.name}?`, `${phone} rings from the clinic’s number.`, 'Call', () => dial(p.id));
    else ask('Go online first', 'Calls go through the clinic’s number, so this phone has to be online.', 'Go online', () => void goOnline());
  };
  return (
    <>
      <View style={layout.gap}>
        <Txt size={24} bold>
          {p.name}
        </Txt>
        <View style={layout.wrap}>
          <LabelBadge of={PATIENT_STATUS[p.status]} />
          {p.emergencyCase && <Badge tone="bad">Emergency</Badge>}
        </View>
        {can('calls.make') && (
          <View style={[layout.row, layout.gap]}>
            <Btn fill kind="primary" icon={Phone} title="Call myself" disabled={call !== null} onPress={callMyself} />
            <Btn
              fill
              icon={Bot}
              title="AI call"
              disabled={!me?.aiEnabled || callNow.isPending}
              onPress={() => ask('Let the AI call now?', `The AI rings ${phone} straight away and talks about ${p.name}’s visit.`, 'Call now', () => callNow.mutate())}
            />
          </View>
        )}
      </View>
      <Card style={layout.gap}>
        <Facts
          items={[
            ['Client', clientName(p.client)],
            ['Phone', phone],
            ['Relation', RELATION[p.relation]],
            ['Age', p.age],
            ['Weight', p.weight && `${p.weight} kg`],
            ['Problem', p.problem],
            ['Next visit', showDateTime(p.nextDate)],
            ['Doctor', p.assignedDoctor && `${p.assignedDoctor.name}, ${p.assignedDoctor.speciality}`],
            ['Next AI call', p.nextCallAt ? `${showDateTime(p.nextCallAt)}, if automatic calls are on` : 'None planned'],
            ...(p.client.doNotCall ? ([['Do not call', 'The AI never calls this client']] as [string, string][]) : []),
          ]}
        />
        <Assign patient={p} />
        <View style={layout.wrap}>
          {can('clients.view') && <Btn small title="Open client" onPress={() => nav.navigate('Client', { id: p.clientId })} />}
          {can('patients.update') && <Btn small icon={Pencil} title="Edit" onPress={() => setEditing(true)} />}
          {can('patients.delete') && (
            <Btn
              small
              kind="danger"
              icon={Trash2}
              title="Delete"
              onPress={() => ask('Delete patient', `${p.name} and all summaries will be gone for good. The calls stay with the client.`, 'Delete', () => remove.mutate(), true)}
            />
          )}
        </View>
      </Card>
      <PatientSummaries patient={p} summaries={p.summary} />
      {can('calls.view') && <PatientCalls id={p.id} />}
      {editing && <PatientForm patient={p} onClose={() => setEditing(false)} />}
    </>
  );
}

function PatientCalls({ id }: { id: string }) {
  const calls = useApiList<Call>('/api/calls', { patientId: id, pageSize: 10 }, { refetchInterval: 10_000 });
  const all = calls.data?.pages.flatMap(p => p.data) ?? [];
  return (
    <Section title="Calls">
      {all.length ? (
        <Rows>
          {all.map(c => (
            <CallRow key={c.id} call={c} />
          ))}
        </Rows>
      ) : (
        <Empty>{calls.isPending ? 'Loading…' : calls.error?.message ?? 'No calls about this patient yet.'}</Empty>
      )}
      {calls.hasNextPage && <Btn small title="Show more" disabled={calls.isFetchingNextPage} onPress={() => void calls.fetchNextPage()} />}
    </Section>
  );
}

function Assign({ patient: p }: { patient: PatientProfile }) {
  const { can } = useMe();
  const assignees = useAssignees(p.assignedTo);
  const assign = useAction((to: string) => api('POST', `/api/patients/${p.id}/assign`, toAssignee(to)), { success: 'Assigned' });
  if (!can('patients.assign')) return <Facts items={[['Assigned to', p.assignedTo.type === 'ai' ? 'AI receptionist' : p.assignedTo.name]]} />;
  return (
    <Select
      label="Assigned to"
      options={assignees}
      value={assign.isPending ? assign.variables : assigneeValue(p.assignedTo)}
      disabled={assign.isPending}
      onChange={to => assign.mutate(to)}
    />
  );
}
