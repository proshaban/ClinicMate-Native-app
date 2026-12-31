import { useCallback, useEffect, useState } from 'react';
import { AppState, PermissionsAndroid } from 'react-native';
import Native from '../native/NativeClinic';
import { dialable } from './labels';

/** The phone's own contacts, for the dialer. They stay on the phone: nothing here is sent or saved. */
export type Contact = { id: string; name: string; phone: string };
/** `keys`: the name as typed on a keypad, from each of its words on. */
type Known = Contact & { digits: string; keys: string[] };

const LETTERS = ['', '', 'abc', 'def', 'ghi', 'jkl', 'mno', 'pqrs', 'tuv', 'wxyz'];
const KEY_OF = new Map(LETTERS.flatMap((letters, key) => [...letters].map((l): [string, string] => [l, String(key)])));

/** "Shaban Khan" is found by 742… and by 542… */
function keysOf(name: string): string[] {
  const words = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map(word => [...word].map(l => KEY_OF.get(l) ?? l).join(''));
  return words.map((_, i) => words.slice(i).join(''));
}

/** Names that begin so first, then numbers that begin so, then numbers with it somewhere. */
export function findContacts(all: Known[], typed: string): Contact[] {
  const digits = typed.replace(/\D/g, '');
  if (digits.length < 2 || /[*#]/.test(typed)) return [];
  const byName = typed.startsWith('+') ? [] : all.filter(k => k.keys.some(key => key.startsWith(digits)));
  const starts = all.filter(k => k.digits.startsWith(digits));
  const has = digits.length < 3 ? [] : all.filter(k => k.digits.includes(digits));
  return [...new Set([...byName, ...starts, ...has])];
}

const { READ_CONTACTS } = PermissionsAndroid.PERMISSIONS;
let asked = false;

/** Asks once while the app runs, when the dialer is first opened. */
export function useContacts(shown: boolean) {
  const [contacts, setContacts] = useState<Known[]>([]);
  const [allowed, setAllowed] = useState(true);

  const load = useCallback(async (ask: boolean) => {
    let may = await PermissionsAndroid.check(READ_CONTACTS);
    if (!may && ask) {
      const answer = await PermissionsAndroid.request(READ_CONTACTS);
      may = answer === 'granted';
      // Android no longer asks: only its settings are left
      if (answer === 'never_ask_again' && asked) Native.openSetting('app');
      asked = true;
    }
    setAllowed(may);
    if (!may) return setContacts([]);
    const rows: { name: string; phone: string }[] = JSON.parse(await Native.getContacts());
    const known = new Map<string, Known>();
    for (const { name, phone: raw } of rows) {
      const phone = dialable(raw) ?? raw.replace(/[^\d+*#]/g, '');
      const id = `${name} ${phone}`;
      if (phone) known.set(id, { id, name, phone, digits: phone.replace(/\D/g, ''), keys: keysOf(name) });
    }
    setContacts([...known.values()]);
  }, []);

  useEffect(() => {
    if (!shown) return;
    load(!asked).catch(() => {});
    // Changed meanwhile in the contacts app or the settings
    const watch = AppState.addEventListener('change', state => {
      if (state === 'active') load(false).catch(() => {});
    });
    return () => watch.remove();
  }, [shown, load]);

  return { contacts, allowed, allow: () => void load(true).catch(() => {}) };
}
