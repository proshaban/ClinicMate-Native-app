import { skipToken, useQuery, useQueryClient } from '@tanstack/react-query';
import { Delete, Phone } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, useWindowDimensions, Vibration, View } from 'react-native';
import { DIALLED } from '../lib/cache';
import { askForContacts, type Contact, findContacts, readContacts, useContacts } from '../lib/contacts';
import { useApi, useMe } from '../lib/hooks';
import { dialable, showPhone } from '../lib/labels';
import { dialNumber, goOnline, toast, useCalls } from '../lib/native';
import type { ClientRow } from '../lib/types';
import { ask, Badge, Btn, Row, Rows, Txt } from '../ui/basics';
import { layout, useColors } from '../ui/theme';

const KEYS = [
  ['1', ''], ['2', 'ABC'], ['3', 'DEF'],
  ['4', 'GHI'], ['5', 'JKL'], ['6', 'MNO'],
  ['7', 'PQRS'], ['8', 'TUV'], ['9', 'WXYZ'],
  ['*', ''], ['0', '+'], ['#', ''],
];
const LONGEST = 18;
const MOST = 20;

/** An Indian number without the country code or the 0 in front, once it is complete. */
const tidy = (typed: string) => {
  const kept = typed.replace(/[^\d*#+]/g, '');
  const whole = kept.length > 10 ? dialable(kept) : null;
  return whole?.length === 10 ? whole : kept.slice(0, LONGEST);
};

/** Any number, called from the clinic's number. `shown`: the tab is open. */
export function Dialer({ shown }: { shown: boolean }) {
  const c = useColors();
  const queries = useQueryClient();
  const { status, call } = useCalls();
  const [number, setNumber] = useState('');
  const { data: last } = useQuery<string>({ queryKey: [DIALLED], queryFn: skipToken, gcTime: Infinity });
  const { contacts, allowed } = useContacts();
  useEffect(() => {
    if (shown) readContacts();
  }, [shown]);
  const matches = useMatches(number, contacts);
  // Too low for the list and the keys together: everything scrolls
  const low = useWindowDimensions().height < 560;
  const Page = low ? ScrollView : View;

  const press = (key: string) => {
    Vibration.vibrate(12);
    setNumber(n => tidy(n + key));
  };
  const start = () => {
    if (!number) return last ? setNumber(last) : undefined;
    const phone = dialable(number);
    if (!phone) return toast('This number is not complete. For another country, start with + and its code.');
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
    ask(`Call ${client.name}?`, 'This client is marked “Do not call”. That stops the AI, not you.', 'Call', go);
  };

  return (
    <Page style={[low ? null : styles.page, { backgroundColor: c.page }]}>
      <ScrollView nestedScrollEnabled keyboardShouldPersistTaps="handled" style={low ? styles.lowList : layout.fill} contentContainerStyle={styles.matches}>
        {matches.length > 0 && (
          <Rows>
            {matches.map(m => (
              <Row
                key={m.id}
                title={m.name}
                note={[m.name !== showPhone(m.phone) && showPhone(m.phone), m.patients].filter(Boolean).join(' · ')}
                right={m.client && <Badge tone="accent">Client</Badge>}
                onPress={() => setNumber(m.phone)}
              />
            ))}
          </Rows>
        )}
        {!allowed && matches.length === 0 && <Btn small kind="ghost" title="Allow contacts, to find people by name" onPress={() => void askForContacts(true).catch(() => {})} />}
      </ScrollView>
      <View style={[layout.row, styles.entry]}>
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
    </Page>
  );
}

type Match = Contact & { client?: boolean; doNotCall?: boolean; patients?: string };

/** The clinic's clients with these digits in their number, and the phone's contacts by name or number. */
function useMatches(typed: string, contacts: Parameters<typeof findContacts>[0]): Match[] {
  const { can } = useMe();
  const digits = /^\+?\d{3,}$/.test(typed) ? typed.replace('+', '') : '';
  const [wanted, setWanted] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setWanted(digits), 300); // not for every key
    return () => clearTimeout(timer);
  }, [digits]);
  const { data } = useApi<ClientRow[]>(`/api/clients?pageSize=10&q=${wanted}`, { enabled: can('clients.view') && wanted !== '' });
  return useMemo(() => {
    const people = findContacts(contacts, typed);
    const nameOf = (phone: string) => contacts.find(p => p.phone === phone)?.name;
    // Until the next answer is here, what still fits of the last one
    const clients = (digits && data ? data : [])
      .filter(m => m.phone.includes(digits))
      .map((m): Match => ({
        id: m.id,
        name: m.name ?? nameOf(m.phone) ?? showPhone(m.phone),
        phone: m.phone,
        client: true,
        doNotCall: m.doNotCall,
        patients: m.patients.map(p => p.name).join(', '),
      }));
    const known = new Set(clients.map(m => m.phone));
    return [...clients, ...people.filter(p => !known.has(p.phone))].slice(0, MOST);
  }, [contacts, typed, digits, data]);
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  matches: { flexGrow: 1, justifyContent: 'flex-end', paddingHorizontal: 16, paddingTop: 12 },
  lowList: { height: 150 },
  entry: { paddingHorizontal: 20, paddingVertical: 4 },
  side: { width: 48 },
  delete: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  number: { height: 60, textAlign: 'center', padding: 0 },
  keys: { flexDirection: 'row', flexWrap: 'wrap', alignSelf: 'center', width: '100%', maxWidth: 400, paddingHorizontal: 16 },
  cell: { width: '33.33%', padding: 4 },
  key: { height: 58, borderRadius: 29, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  digit: { lineHeight: 32 },
  letters: { lineHeight: 13, letterSpacing: 1.5 },
  call: { alignSelf: 'center', marginTop: 8, marginBottom: 16, width: 68, height: 68, borderRadius: 34, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', backgroundColor: '#1a8a48' },
  off: { opacity: 0.4 },
});
