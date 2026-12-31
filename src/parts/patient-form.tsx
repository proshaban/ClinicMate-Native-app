import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { api } from '../lib/api';
import { useAction, useApi, useMe } from '../lib/hooks';
import { options, PATIENT_STATUS, RELATION } from '../lib/labels';
import { istIso, istParts } from '../lib/time';
import type { Doctor, Named, Patient, PatientStatus, Relation } from '../lib/types';
import { Card, Txt } from '../ui/basics';
import { DateField, Input, Select, Switch, TimeField } from '../ui/fields';
import { Form } from '../ui/form';
import { layout, useColors } from '../ui/theme';

/** The people a patient can be given to, as options of a select. "ai" is the AI. */
export function useAssignees(keep?: Patient['assignedTo']) {
  const { can } = useMe();
  const { data = [] } = useApi<Named[]>('/api/team/assignable', { enabled: can('patients.assign') });
  const members = keep?.type === 'member' && !data.some(m => m.id === keep.id) ? [...data, keep] : data;
  return [{ value: 'ai', label: 'AI receptionist' }, ...members.map(m => ({ value: m.id, label: m.name }))];
}
export const toAssignee = (value: string) => (value === 'ai' ? { type: 'ai' } : { type: 'member', id: value });
export const assigneeValue = (to: Patient['assignedTo']) => (to.type === 'ai' ? 'ai' : to.id);

/** Adds a patient, or changes one. A new one belongs to `clientId`, or to the phone number typed. */
export function PatientForm({ patient, clientId, onClose, onCreated }: {
  patient?: Patient;
  clientId?: string;
  onClose: () => void;
  onCreated?: (patient: Patient) => void;
}) {
  const { can } = useMe();
  const [phone, setPhone] = useState('');
  const [name, setName] = useState(patient?.name ?? '');
  const [relation, setRelation] = useState<string>(patient?.relation ?? '');
  const [age, setAge] = useState(patient?.age?.toString() ?? '');
  const [weight, setWeight] = useState(patient?.weight?.toString() ?? '');
  const [problem, setProblem] = useState(patient?.problem ?? '');
  const [emergency, setEmergency] = useState(patient?.emergencyCase ?? false);
  const [status, setStatus] = useState<PatientStatus>(patient?.status ?? 'new');
  const [assignee, setAssignee] = useState(patient ? assigneeValue(patient.assignedTo) : 'ai');
  const [doctor, setDoctor] = useState(patient?.assignedDoctor?.id ?? '');
  const booked = patient?.nextDate ? istParts(patient.nextDate) : { date: '', time: '' };
  const [date, setDate] = useState(booked.date);
  const [time, setTime] = useState(booked.time);
  const assignees = useAssignees(patient?.assignedTo);

  const save = useAction(
    () => {
      const number = (text: string) => (text.trim() === '' ? null : Number(text.replace(',', '.')));
      const fields = {
        name,
        age: number(age),
        weight: number(weight),
        problem: problem.trim() || null,
        emergencyCase: emergency,
        status,
        assignedDoctorId: doctor || null,
        ...(relation ? { relation: relation as Relation } : {}),
        ...(date !== booked.date || time !== booked.time ? { nextDate: date && time ? istIso(date, time) : null } : {}),
        ...(can('patients.assign') ? { assignedTo: toAssignee(assignee) } : {}),
      };
      return patient
        ? api<Patient>('PATCH', `/api/patients/${patient.id}`, fields)
        : api<Patient>('POST', '/api/patients', { ...fields, ...(clientId ? { clientId } : { phone }) });
    },
    {
      success: patient ? 'Patient saved' : 'Patient added',
      onDone: saved => {
        onClose();
        if (!patient) onCreated?.(saved);
      },
    },
  );
  const asksPhone = !patient && !clientId;

  return (
    <Form
      title={patient ? 'Edit patient' : 'Add patient'}
      submit={patient ? 'Save' : 'Add patient'}
      needs={{ ...(asksPhone ? { Phone: phone } : {}), 'Patient’s name': name, ...(date ? { Time: time } : {}), ...(time ? { Date: date } : {}) }}
      pending={save.isPending}
      onSubmit={() => save.mutate()}
      onClose={onClose}
    >
      {asksPhone && (
        <Input label="Phone" keyboardType="phone-pad" placeholder="98765 43210" hint="10-digit Indian number. A known number adds the patient to that client." value={phone} onChangeText={setPhone} />
      )}
      <Input label="Patient’s name" maxLength={100} autoCapitalize="words" value={name} onChangeText={setName} />
      <Select label="Who they are to the client" empty={patient ? undefined : 'Choose automatically'} options={options(RELATION)} value={relation} onChange={setRelation} />
      <View style={[layout.row, layout.gap]}>
        <View style={layout.fill}>
          <Input label="Age" keyboardType="number-pad" maxLength={3} value={age} onChangeText={setAge} />
        </View>
        <View style={layout.fill}>
          <Input label="Weight (kg)" keyboardType="decimal-pad" maxLength={6} value={weight} onChangeText={setWeight} />
        </View>
      </View>
      <Input label="Problem" lines={2} maxLength={2000} value={problem} onChangeText={setProblem} />
      <Select label="Status" options={options(PATIENT_STATUS)} value={status} onChange={v => setStatus(v as PatientStatus)} />
      {can('patients.assign') && (
        <Select
          label="Assigned to"
          options={assignees}
          value={assignee}
          onChange={setAssignee}
          hint={assignee === 'ai' ? 'The AI may call this patient when automatic calls are on.' : undefined}
        />
      )}
      <Switch label="Emergency" checked={emergency} onChange={setEmergency} />
      <Card style={layout.gap}>
        <Txt bold>Next visit</Txt>
        <Visit {...{ doctor, setDoctor, date, setDate, time, setTime, booked }} current={patient?.assignedDoctor ?? null} />
      </Card>
    </Form>
  );
}

function Visit({ doctor, setDoctor, date, setDate, time, setTime, booked, current }: {
  doctor: string;
  setDoctor: (id: string) => void;
  date: string;
  setDate: (date: string) => void;
  time: string;
  setTime: (time: string) => void;
  booked: { date: string; time: string };
  current: Named | null;
}) {
  const c = useColors();
  const { can } = useMe();
  const seesDoctors = can('doctors.view');
  const { data: doctors = [] } = useApi<Doctor[]>('/api/doctors?active=true', { enabled: seesDoctors });
  const slots = useApi<{ slots: string[] }>(`/api/doctors/${doctor}/slots?date=${date}`, { enabled: seesDoctors && Boolean(doctor && date) });
  const choices = doctors.map(d => ({ value: d.id, label: `${d.name}, ${d.speciality}` }));
  if (current && !doctors.some(d => d.id === current.id)) choices.push({ value: current.id, label: current.name });
  // The patient's own slot is taken by themselves
  const own = doctor === current?.id && date === booked.date ? [booked.time] : [];
  const free = [...new Set([...(slots.data?.slots ?? []), ...own])].sort();
  return (
    <>
      <Select label="Doctor" empty="No doctor yet" options={choices} value={doctor} onChange={setDoctor} />
      <DateField
        label="Date"
        clear
        value={date}
        onChange={next => {
          setDate(next);
          if (!next) setTime('');
        }}
      />
      <TimeField label="Time" value={time} onChange={setTime} />
      {seesDoctors && Boolean(doctor && date) && !slots.isPending && (
        <>
          <Txt size={14} soft>
            {free.length ? 'Free slots' : 'This doctor has no free slot on this day.'}
          </Txt>
          <View style={layout.wrap}>
            {free.map(slot => (
              <Pressable
                key={slot}
                accessibilityRole="button"
                accessibilityState={{ selected: slot === time }}
                onPress={() => setTime(slot)}
                style={[styles.slot, { borderColor: slot === time ? c.accent : c.line, backgroundColor: slot === time ? c.accent : 'transparent' }]}
              >
                <Txt size={15} color={slot === time ? c.onAccent : c.ink}>
                  {slot}
                </Txt>
              </Pressable>
            ))}
          </View>
        </>
      )}
    </>
  );
}

const styles = StyleSheet.create({ slot: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, minHeight: 38, justifyContent: 'center' } });
