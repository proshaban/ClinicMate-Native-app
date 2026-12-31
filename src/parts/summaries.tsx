import { Pencil, Plus, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { api } from '../lib/api';
import { useAction, useMe } from '../lib/hooks';
import { options, PATIENT_STATUS } from '../lib/labels';
import { showDateTime } from '../lib/time';
import type { Patient, PatientStatus, Summary } from '../lib/types';
import { useNav } from '../nav';
import { ask, Btn, Card, Empty, IconBtn, LabelBadge, Section, Txt } from '../ui/basics';
import { Input, Select } from '../ui/fields';
import { Form } from '../ui/form';
import { layout } from '../ui/theme';

export function SummaryCard({ summary: s, onEdit, onDelete, linked = true }: { summary: Summary; onEdit?: () => void; onDelete?: () => void; linked?: boolean }) {
  const { can } = useMe();
  const nav = useNav();
  const { callId } = s;
  return (
    <Card style={layout.gap}>
      <View style={layout.between}>
        <View style={layout.fill}>
          <Txt bold>{s.title}</Txt>
          <Txt size={14} soft>
            {showDateTime(s.dateTime)} · {s.source === 'ai' ? 'written by the AI' : `by ${s.createdBy?.name ?? 'a former member'}`}
          </Txt>
        </View>
        {s.status && <LabelBadge of={PATIENT_STATUS[s.status]} />}
      </View>
      <Txt selectable>{s.details}</Txt>
      {(onEdit || onDelete || (linked && callId && can('calls.view'))) && (
        <View style={layout.between}>
          {linked && callId && can('calls.view') ? <Btn small kind="ghost" title="Open the call" onPress={() => nav.navigate('Call', { id: callId })} /> : <View />}
          <View style={layout.row}>
            {onEdit && <IconBtn label="Edit summary" icon={Pencil} onPress={onEdit} />}
            {onDelete && <IconBtn label="Delete summary" icon={Trash2} onPress={onDelete} />}
          </View>
        </View>
      )}
    </Card>
  );
}

export function PatientSummaries({ patient, summaries }: { patient: Patient; summaries: Summary[] }) {
  const { can } = useMe();
  const [editing, setEditing] = useState<Summary | 'new' | null>(null);
  const path = `/api/patients/${patient.id}/summaries`;
  const remove = useAction((s: Summary) => api('DELETE', `${path}/${s.id}`), { success: 'Summary deleted' });
  return (
    <Section title="Summaries" action={can('patients.update') && <Btn small icon={Plus} title="Write" onPress={() => setEditing('new')} />}>
      {summaries.length ? (
        summaries.map(s => (
          <SummaryCard
            key={s.id}
            summary={s}
            onEdit={can('patients.update') ? () => setEditing(s) : undefined}
            onDelete={can('patients.delete') ? () => ask('Delete summary', `“${s.title}” will be gone for good.`, 'Delete', () => remove.mutate(s), true) : undefined}
          />
        ))
      ) : (
        <Empty>No summaries yet. They appear after calls, or you can write one.</Empty>
      )}
      {editing && <SummaryForm path={path} status={patient.status} summary={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
    </Section>
  );
}

function SummaryForm({ path, status, summary, onClose }: { path: string; status: PatientStatus; summary?: Summary; onClose: () => void }) {
  const [title, setTitle] = useState(summary?.title ?? '');
  const [details, setDetails] = useState(summary?.details ?? '');
  const [next, setNext] = useState<PatientStatus>(status);
  const save = useAction(
    () => (summary ? api('PATCH', `${path}/${summary.id}`, { title, details }) : api('POST', path, { title, details, status: next })),
    { success: 'Summary saved', onDone: onClose },
  );
  return (
    <Form title={summary ? 'Edit summary' : 'Write summary'} needs={{ Title: title, Details: details }} pending={save.isPending} onSubmit={() => save.mutate()} onClose={onClose}>
      <Input label="Title" maxLength={200} value={title} onChangeText={setTitle} />
      <Input label="Details" lines={8} maxLength={10000} value={details} onChangeText={setDetails} />
      {!summary && (
        <Select label="Patient’s status now" options={options(PATIENT_STATUS)} value={next} onChange={v => setNext(v as PatientStatus)} hint="Also changes the patient’s status." />
      )}
    </Form>
  );
}
