import { skipToken, useQuery, useQueryClient } from '@tanstack/react-query';
import { Delete, Phone } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, Vibration, View } from 'react-native';
import { DIALLED } from '../lib/cache';
import { useApi, useMe } from '../lib/hooks';
import { clientName, local10, showPhone } from '../lib/labels';
import { dialNumber, goOnline, toast, useCalls } from '../lib/native';
import type { ClientRow } from '../lib/types';
import { ask, Row, Rows, Txt } from '../ui/basics';
import { layout, useColors } from '../ui/theme';

const KEYS = [
  ['1', ''], ['2', 'ABC'], ['3', 'DEF'],
  ['4', 'GHI'], ['5', 'JKL'], ['6', 'MNO'],
  ['7', 'PQRS'], ['8', 'TUV'], ['9', 'WXYZ'],
  ['*', ''], ['0', '+'], ['#', ''],
];
const LONGEST = 16;

/** Without the country code or the 0 in front, once the number is complete. */
const tidy = (typed: string) => {
  const kept = typed.replace(/[^\d*#+]/g, '');
  return (kept.length > 10 && local10(kept)) || kept.slice(0, LONGEST);
};

/** Any Indian number, called from the clinic's number. */
export function Dialer() {
  const c = useColors();
  const queries = useQueryClient();
  const { status, call } = useCalls();
  const [number, setNumber] = useState('');
  const { data: last } = useQuery<string>({ queryKey: [DIALLED], queryFn: skipToken, gcTime: Infinity });
  const matches = useMatches(number);

  const press = (key: string) => {
    Vibration.vibrate(12);
    setNumber(n => tidy(n + key));
  };
  const start = () => {
    if (!number) return last ? setNumber(last) : undefined;
    const phone = local10(number);
    if (!phone) return toast('Enter a 10-digit Indian number');
    if (status === 'offline') {
      return ask('Go online first', 'Calls go through the clinic’s number, so this phone has to be online. Then call again.', 'Go online', () => void goOnline());
    }
    const go = () => {
      dialNumber(phone);
      queries.setQueryData([DIALLED], phone);
      setNumber('');
    };
    const client = matches.find(m => m.phone === phone);
    if (!client?.doNotCall) return go();
    ask(`Call ${clientName(client)}?`, 'This client is marked “Do not call”. That stops the AI, not you.', 'Call', go);
  };

  return (
    <ScrollView style={{ backgroundColor: c.page }} contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      <View style={styles.matches}>
        {matches.length > 0 && (
          <Rows>
            {matches.map(m => (
              <Row
                key={m.id}
                title={clientName(m)}
                note={[m.name && showPhone(m.phone), m.patients.map(p => p.name).join(', ')].filter(Boolean).join(' · ')}
                onPress={() => setNumber(m.phone)}
              />
            ))}
          </Rows>
        )}
      </View>
      <View style={layout.row}>
        <View style={styles.side} />
        {/* A text field for the sake of a long press: paste and copy */}
        <TextInput
          accessibilityLabel="Number to call"
          value={showPhone(number)}
          onChangeText={text => setNumber(tidy(text))}
          showSoftInputOnFocus={false}
          caretHidden
          style={[layout.fill, styles.number, { color: c.ink, fontSize: number.length > 12 ? 24 : 32 }]}
        />
        <View style={styles.side}>
          {number !== '' && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Delete the last digit"
              accessibilityHint="Hold to delete the whole number"
              onPress={() => setNumber(n => n.slice(0, -1))}
              onLongPress={() => setNumber('')}
              android_ripple={{ color: c.line, borderless: true }}
              style={styles.delete}
            >
              <Delete size={24} color={c.soft} />
            </Pressable>
          )}
        </View>
      </View>
      <View style={styles.keys}>
        {KEYS.map(([key, letters]) => (
          <View key={key} style={styles.cell}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={key}
              onPress={() => press(key)}
              onLongPress={key === '0' ? () => press('+') : undefined}
              android_ripple={{ color: c.line }}
              style={[styles.key, { backgroundColor: c.surface }]}
            >
              <Txt size={27} style={styles.digit}>
                {key}
              </Txt>
              {letters !== '' && (
                <Txt size={11} soft style={styles.letters}>
                  {letters}
                </Txt>
              )}
            </Pressable>
          </View>
        ))}
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={number || !last ? 'Call' : 'Enter the last number again'}
        accessibilityState={{ disabled: call !== null }}
        disabled={call !== null}
        onPress={start}
        android_ripple={{ color: '#ffffff55' }}
        style={[styles.call, call !== null && styles.off]}
      >
        <Phone size={28} color="#ffffff" />
      </Pressable>
    </ScrollView>
  );
}

/** Clients whose number has these digits in it, a moment after the last one was typed. */
function useMatches(number: string): ClientRow[] {
  const { can } = useMe();
  const [digits, setDigits] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setDigits(/^\d{3,}$/.test(number) ? number : ''), 300);
    return () => clearTimeout(timer);
  }, [number]);
  const { data = [] } = useApi<ClientRow[]>(`/api/clients?pageSize=10&q=${digits}`, { enabled: can('clients.view') && digits !== '' });
  // Until the next answer is here, what still fits of the last one
  return number.length < 3 ? [] : data.filter(m => m.phone.includes(number)).slice(0, 2);
}

const styles = StyleSheet.create({
  page: { flexGrow: 1, paddingHorizontal: 20, paddingBottom: 16, gap: 8 },
  matches: { flexGrow: 1, justifyContent: 'flex-end', paddingTop: 12 },
  side: { width: 48 },
  delete: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  number: { height: 60, textAlign: 'center', padding: 0 },
  keys: { flexDirection: 'row', flexWrap: 'wrap', alignSelf: 'center', width: '100%', maxWidth: 380 },
  cell: { width: '33.33%', padding: 4 },
  key: { height: 58, borderRadius: 29, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  digit: { lineHeight: 32 },
  letters: { lineHeight: 13, letterSpacing: 1.5 },
  call: { alignSelf: 'center', width: 68, height: 68, borderRadius: 34, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', backgroundColor: '#1a8a48' },
  off: { opacity: 0.4 },
});
