import { Phone, PhoneOff } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { api } from '../../lib/api';
import { useApi } from '../../lib/hooks';
import { CALL_TYPE, options, showPhone } from '../../lib/labels';
import { mayUseMic, toast, useCalls } from '../../lib/native';
import type { CallType, Patient, PhoneNumber } from '../../lib/types';
import Native from '../../native/NativeClinic';
import { Btn, Empty, Loaded, Screen, Txt } from '../../ui/basics';
import { Select } from '../../ui/fields';
import { useColors } from '../../ui/theme';

type Line = { role: 'user' | 'model'; text: string };
type Told = { type: 'ready' | 'interrupted' | 'closed' } | { type: 'transcript'; role: Line['role']; text: string } | { type: 'error'; message: string };

export function TestCallTab() {
  const c = useColors();
  const patients = useApi<Patient[]>('/api/patients?pageSize=100');
  const { data: numbers = [] } = useApi<PhoneNumber[]>('/api/settings/numbers');
  const { call } = useCalls();
  const [patientId, setPatientId] = useState('');
  const [type, setType] = useState<CallType>('inbound_new');
  const [numberId, setNumberId] = useState('');
  const [state, setState] = useState<'idle' | 'connecting' | 'live'>('idle');
  const [lines, setLines] = useState<Line[]>([]);
  const attempt = useRef(0); // goes up with every start and end, so that a late answer is noticed

  useEffect(() => {
    const listening = Native.onTest(json => {
      const m = JSON.parse(json) as Told;
      if (m.type === 'ready') setState('live');
      if (m.type === 'transcript') setLines(l => [...l, { role: m.role, text: m.text }]);
      if (m.type === 'error') {
        toast(m.message);
        Native.stopTest();
      }
      if (m.type === 'error' || m.type === 'closed') setState('idle');
    });
    return () => {
      listening.remove();
      attempt.current = -1;
      Native.stopTest();
    };
  }, []);

  async function start() {
    const mine = ++attempt.current;
    if (!(await mayUseMic()) || attempt.current !== mine) return;
    setState('connecting');
    setLines([]);
    try {
      const { token } = await api<{ token: string }>('POST', '/api/settings/test-call', { patientId, type, ...(numberId ? { numberId } : {}) });
      if (attempt.current === mine) Native.startTest(token);
    } catch (err) {
      if (attempt.current !== mine) return;
      setState('idle');
      toast((err as Error).message);
    }
  }
  function end() {
    attempt.current++;
    Native.stopTest();
    setState('idle');
  }

  const idle = state === 'idle';
  return (
    <Screen>
      <Txt soft>Talk to the AI with your microphone, as a patient would by phone. Bookings really are saved; the call itself is not kept.</Txt>
      <Loaded query={patients}>
        {list => (
          <View style={styles.form}>
            <Select
              label="Call as"
              disabled={!idle}
              empty={list.length ? 'Choose a patient' : 'Add a patient first'}
              options={list.map(p => ({ value: p.id, label: `${p.name}, ${showPhone(p.phone)}` }))}
              value={patientId}
              onChange={setPatientId}
            />
            <Select label="Kind of call" disabled={!idle} options={options(CALL_TYPE)} value={type} onChange={next => setType(next as CallType)} />
            <Select
              label="Settings of"
              disabled={!idle}
              empty="Shared settings"
              options={numbers.map(n => ({ value: n.id, label: `${n.label}, ${n.number}` }))}
              value={numberId}
              onChange={setNumberId}
            />
            {idle ? (
              <Btn kind="primary" icon={Phone} title="Start test call" disabled={call !== null || !patientId} onPress={() => void start()} />
            ) : (
              <Btn kind="danger" icon={PhoneOff} title={state === 'connecting' ? 'Connecting… (tap to stop)' : 'End call'} onPress={end} />
            )}
          </View>
        )}
      </Loaded>
      {lines.length ? (
        <View style={styles.lines} accessibilityLiveRegion="polite">
          {lines.map((line, i) => (
            <View
              key={i}
              style={[
                styles.line,
                line.role === 'user' ? { alignSelf: 'flex-end', backgroundColor: c.accentTint, borderColor: c.accentTint } : { backgroundColor: c.surface, borderColor: c.line },
              ]}
            >
              <Txt>{line.text}</Txt>
            </View>
          ))}
        </View>
      ) : (
        <Empty>{state === 'live' ? 'Connected. Say something.' : 'The conversation appears here.'}</Empty>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  form: { gap: 16 },
  lines: { gap: 8 },
  line: { alignSelf: 'flex-start', maxWidth: '88%', borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 8 },
});
