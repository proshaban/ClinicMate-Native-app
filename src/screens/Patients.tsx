import { type RouteProp, useRoute } from '@react-navigation/native';
import { Plus } from 'lucide-react-native';
import { useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { useApiList, useMe } from '../lib/hooks';
import { options, PATIENT_STATUS } from '../lib/labels';
import { dayAfter, istIso, istParts } from '../lib/time';
import type { Patient } from '../lib/types';
import { type Tabs, useNav } from '../nav';
import { PatientForm, useAssignees } from '../parts/patient-form';
import { LongList, PatientRow } from '../parts/rows';
import { Btn } from '../ui/basics';
import { SearchBox, Select } from '../ui/fields';

const WHEN = [
  { value: 'today', label: 'Visit today' },
  { value: 'coming', label: 'Visit coming up' },
  { value: 'overdue', label: 'Visit date passed' },
];

export default function PatientsPage() {
  const { can } = useMe();
  const nav = useNav();
  const { params } = useRoute<RouteProp<Tabs, 'Patients'>>();
  const [adding, setAdding] = useState(false);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [when, setWhen] = useState('');
  const [assignedTo, setAssignedTo] = useState('');
  const [emergency, setEmergency] = useState('');
  const assignees = useAssignees();

  // Coming from a figure on the dashboard
  const [seen, setSeen] = useState<typeof params>();
  if (params !== seen) {
    setSeen(params);
    setStatus(params?.status ?? '');
    setWhen(params?.when ?? '');
  }

  const today = istParts().date;
  const patients = useApiList<Patient>('/api/patients', {
    q,
    status,
    assignedTo,
    emergencyCase: emergency && 'true',
    nextFrom: when === 'today' || when === 'coming' ? istIso(today, '00:00') : '',
    nextTo: when === 'today' ? dayAfter(today) : when === 'overdue' ? istIso(today, '00:00') : '',
    sort: when ? 'nextDate' : '',
  });
  return (
    <>
      <LongList
        query={patients}
        empty="No patients found."
        row={p => <PatientRow patient={p} />}
        head={
          <>
            <SearchBox placeholder="Search name or phone" onSearch={setQ} />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
              <Select filter label="Status" empty="Any status" options={options(PATIENT_STATUS)} value={status} onChange={setStatus} />
              <Select filter label="Visit" empty="Any visit" options={WHEN} value={when} onChange={setWhen} />
              {can('patients.view_all') && (
                <Select filter label="Assigned to" empty="Anyone" options={[{ value: 'me', label: 'Me' }, ...assignees]} value={assignedTo} onChange={setAssignedTo} />
              )}
              <Select filter label="Cases" empty="All cases" options={[{ value: 'yes', label: 'Emergencies' }]} value={emergency} onChange={setEmergency} />
            </ScrollView>
            {can('patients.create') && <Btn kind="primary" icon={Plus} title="Add patient" onPress={() => setAdding(true)} />}
          </>
        }
      />
      {adding && <PatientForm onClose={() => setAdding(false)} onCreated={p => nav.navigate('Patient', { id: p.id })} />}
    </>
  );
}

const styles = StyleSheet.create({ filters: { gap: 8 } });
