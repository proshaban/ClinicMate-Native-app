import { Pencil, Plus, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { api } from '../lib/api';
import { useAction, useApi, useMe } from '../lib/hooks';
import { clientName, showPhone } from '../lib/labels';
import type { ClientProfile } from '../lib/types';
import { useNav, useParams } from '../nav';
import { CallBack } from '../parts/call-back';
import { ClientForm } from '../parts/client-form';
import { PatientForm } from '../parts/patient-form';
import { CallRow, PatientRow } from '../parts/rows';
import { SummaryCard } from '../parts/summaries';
import { ask, Badge, Btn, Empty, Loaded, Rows, Screen, Section, Txt } from '../ui/basics';
import { layout } from '../ui/theme';

export default function ClientPage() {
  const { id } = useParams<'Client'>();
  const client = useApi<ClientProfile>(`/api/clients/${id}`);
  return <Screen onRefresh={client.refetch}><Loaded query={client}>{c => <Profile client={c} />}</Loaded></Screen>;
}

function Profile({ client: c }: { client: ClientProfile }) {
  const { can } = useMe();
  const nav = useNav();
  const [form, setForm] = useState<'edit' | 'patient' | null>(null);
  const remove = useAction(() => api('DELETE', `/api/clients/${c.id}`), { success: 'Client deleted', onDone: () => nav.goBack() });
  const patients = c.patients.length === 1 ? '1 patient' : `${c.patients.length} patients`;
  return (
    <>
      <View style={layout.gap}>
        <Txt size={24} bold>
          {clientName(c)}
        </Txt>
        <View style={layout.wrap}>
          <Txt soft selectable>
            {showPhone(c.phone)}
          </Txt>
          {c.doNotCall && <Badge tone="warn">Do not call</Badge>}
        </View>
        <CallBack client={c} label="Call" />
        <View style={layout.wrap}>
          {can('clients.update') && <Btn small icon={Pencil} title="Edit" onPress={() => setForm('edit')} />}
          {can('clients.delete') && (
            <Btn
              small
              kind="danger"
              icon={Trash2}
              title="Delete"
              onPress={() => ask('Delete client', `${clientName(c)} will be gone for good, with ${patients}, all calls and all summaries.`, 'Delete everything', () => remove.mutate(), true)}
            />
          )}
        </View>
      </View>
      {can('patients.view') && (
        <Section title="Patients" action={can('patients.create') && <Btn small icon={Plus} title="Add patient" onPress={() => setForm('patient')} />}>
          {c.patients.length ? (
            <Rows>
              {c.patients.map(p => (
                <PatientRow key={p.id} patient={p} />
              ))}
            </Rows>
          ) : (
            <Empty>No patients yet.</Empty>
          )}
        </Section>
      )}
      {can('calls.view') && (
        <Section title="Latest calls">
          {c.calls.length ? (
            <Rows>
              {c.calls.map(call => (
                <CallRow key={call.id} call={call} />
              ))}
            </Rows>
          ) : (
            <Empty>No calls yet.</Empty>
          )}
        </Section>
      )}
      {can('patients.view') && (
        <Section title="Latest summaries">{c.summaries.length ? c.summaries.map(s => <SummaryCard key={s.id} summary={s} />) : <Empty>No summaries yet.</Empty>}</Section>
      )}
      {form === 'edit' && <ClientForm client={c} onClose={() => setForm(null)} />}
      {form === 'patient' && <PatientForm clientId={c.id} onClose={() => setForm(null)} />}
    </>
  );
}
