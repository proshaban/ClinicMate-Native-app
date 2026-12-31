import { Pencil, Plus, Trash2, X } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { api } from '../lib/api';
import { useAction, useApi, useMe } from '../lib/hooks';
import { WEEKDAYS } from '../lib/time';
import type { Doctor, Shift } from '../lib/types';
import { ask, Badge, Btn, Card, Empty, Facts, IconBtn, Loaded, Screen, Txt } from '../ui/basics';
import { Input, NumberInput, Switch, TimeField } from '../ui/fields';
import { Form } from '../ui/form';
import { layout, useColors } from '../ui/theme';

export default function DoctorsPage() {
  const c = useColors();
  const { can } = useMe();
  const doctors = useApi<Doctor[]>('/api/doctors');
  const [editing, setEditing] = useState<Doctor | 'new' | null>(null);
  const remove = useAction((d: Doctor) => api('DELETE', `/api/doctors/${d.id}`), { success: 'Doctor deleted' });
  const may = can('doctors.manage');
  return (
    <Screen onRefresh={doctors.refetch}>
      <Txt soft>The AI offers callers only these doctors and their free slots.</Txt>
      {may && <Btn kind="primary" icon={Plus} title="Add doctor" onPress={() => setEditing('new')} />}
      <Loaded query={doctors}>
        {list =>
          list.length ? (
            list.map(d => (
              <Card key={d.id} style={layout.gap}>
                <View style={layout.between}>
                  <View style={layout.fill}>
                    <Txt size={18} bold>
                      {d.name}
                    </Txt>
                    <Txt soft>
                      {d.speciality}, {d.designation}
                    </Txt>
                  </View>
                  {may && (
                    <View style={layout.row}>
                      <IconBtn label={`Edit ${d.name}`} icon={Pencil} onPress={() => setEditing(d)} />
                      <IconBtn
                        label={`Delete ${d.name}`}
                        icon={Trash2}
                        onPress={() =>
                          ask('Delete doctor', `${d.name} will be gone for good. To only stop new bookings, edit the doctor and turn “Active” off.`, 'Delete', () => remove.mutate(d), true)
                        }
                      />
                    </View>
                  )}
                </View>
                {!d.active && <Badge>Not active</Badge>}
                {d.timings.length ? (
                  <Facts
                    items={WEEKDAYS.flatMap((name, day): [string, string][] => {
                      const shifts = d.timings.filter(t => t.weekday === day);
                      return shifts.length ? [[name, shifts.map(s => `${s.start} to ${s.end}`).join(', ')]] : [];
                    })}
                  />
                ) : (
                  <Txt color={c.warn}>No timings yet, so nobody can book.</Txt>
                )}
              </Card>
            ))
          ) : (
            <Empty>No doctors yet. Until you add some, the AI can’t book visits.</Empty>
          )
        }
      </Loaded>
      {editing && <DoctorForm doctor={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
    </Screen>
  );
}

type Line = Shift & { key: number };

function DoctorForm({ doctor, onClose }: { doctor?: Doctor; onClose: () => void }) {
  const [name, setName] = useState(doctor?.name ?? '');
  const [designation, setDesignation] = useState(doctor?.designation ?? '');
  const [speciality, setSpeciality] = useState(doctor?.speciality ?? '');
  const [slotMinutes, setSlotMinutes] = useState(doctor?.slotMinutes ?? 30);
  const [active, setActive] = useState(doctor?.active ?? true);
  const [shifts, setShifts] = useState<Line[]>(() => (doctor?.timings ?? []).map(({ weekday, start, end }, key) => ({ weekday, start, end, key })));
  const [nextKey, setNextKey] = useState(shifts.length);
  const save = useAction(
    () => {
      const data = { name, designation, speciality, slotMinutes, active, timings: shifts.map(({ weekday, start, end }) => ({ weekday, start, end })) };
      return doctor ? api('PATCH', `/api/doctors/${doctor.id}`, data) : api('POST', '/api/doctors', data);
    },
    { success: 'Doctor saved', onDone: onClose },
  );
  const change = (key: number, part: Partial<Shift>) => setShifts(shifts.map(s => (s.key === key ? { ...s, ...part } : s)));
  const add = (weekday: number) => {
    // A second shift starts empty; a first one copies another day's
    const second = shifts.some(s => s.weekday === weekday);
    const like = second ? { start: '', end: '' } : shifts[shifts.length - 1] ?? { start: '10:00', end: '18:00' };
    setShifts([...shifts, { weekday, start: like.start, end: like.end, key: nextKey }]);
    setNextKey(nextKey + 1);
  };

  return (
    <Form
      title={doctor ? 'Edit doctor' : 'Add doctor'}
      needs={{
        Name: name,
        Designation: designation,
        Speciality: speciality,
        'Minutes per visit': slotMinutes,
        'the times of every shift': shifts.every(s => s.start && s.end) || null,
      }}
      pending={save.isPending}
      onSubmit={() => save.mutate()}
      onClose={onClose}
    >
      <Input label="Name" maxLength={100} autoCapitalize="words" placeholder="Dr. Anita Rao" value={name} onChangeText={setName} />
      <Input label="Designation" maxLength={100} placeholder="MD" value={designation} onChangeText={setDesignation} />
      <Input label="Speciality" maxLength={100} placeholder="Cardiology" value={speciality} onChangeText={setSpeciality} />
      <NumberInput label="Minutes per visit" limits={[5, 240]} value={slotMinutes} onChange={setSlotMinutes} />
      <Switch label="Active" hint="Only active doctors are offered to callers." checked={active} onChange={setActive} />
      <Txt bold>Weekly timings</Txt>
      <Card style={layout.gap}>
        {WEEKDAYS.map((day, weekday) => {
          const own = shifts.filter(s => s.weekday === weekday);
          return (
            <View key={day} style={styles.day}>
              <View style={layout.between}>
                <Txt style={styles.name}>{day}</Txt>
                <Txt soft style={layout.fill}>
                  {own.length ? '' : 'Off'}
                </Txt>
                <Btn small kind="ghost" icon={Plus} title="Shift" onPress={() => add(weekday)} />
              </View>
              {own.map(s => (
                <View key={s.key} style={[layout.row, styles.shift]}>
                  <TimeField bare label={`${day} from`} value={s.start} onChange={start => change(s.key, { start })} />
                  <Txt soft>to</Txt>
                  <TimeField bare label={`${day} until`} value={s.end} onChange={end => change(s.key, { end })} />
                  <IconBtn label={`Remove this ${day} shift`} icon={X} onPress={() => setShifts(shifts.filter(x => x.key !== s.key))} />
                </View>
              ))}
            </View>
          );
        })}
      </Card>
    </Form>
  );
}

const styles = StyleSheet.create({ day: { gap: 6 }, name: { width: 100 }, shift: { gap: 8, flexWrap: 'wrap' } });
