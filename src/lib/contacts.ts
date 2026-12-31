import { useSyncExternalStore } from 'react';
import { AppState, PermissionsAndroid } from 'react-native';
import Native from '../native/NativeClinic';
import { dialable } from './labels';

/** The phone's own contacts, for the dialer and the names in the call history. They stay on the phone: nothing here is sent or saved. */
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

// ── One copy for all pages ────────────────────────────────────────────────

const { READ_CONTACTS } = PermissionsAndroid.PERMISSIONS;
const FRESH_MS = 60_000;

type State = { contacts: Known[]; names: Map<string, string>; allowed: boolean };
let state: State = { contacts: [], names: new Map(), allowed: true };
let last = '';
let readAt = 0;
let asked = false;
const listeners = new Set<() => void>();
const set = (next: State) => {
  state = next;
  listeners.forEach(l => l());
};

function understand(json: string): State {
  const known = new Map<string, Known>();
  const names = new Map<string, string>();
  for (const { name, phone: raw } of JSON.parse(json) as { name: string; phone: string }[]) {
    const phone = dialable(raw) ?? raw.replace(/[^\d+*#]/g, '');
    if (!phone) continue;
    const id = `${name} ${phone}`;
    known.set(id, { id, name, phone, digits: phone.replace(/\D/g, ''), keys: keysOf(name) });
    // A contact without a name has its number there
    if (/\p{L}/u.test(name) && !names.has(phone)) names.set(phone, name);
  }
  return { contacts: [...known.values()], names, allowed: true };
}

async function read(): Promise<void> {
  if (!(await PermissionsAndroid.check(READ_CONTACTS))) {
    last = '';
    readAt = 0;
    if (state.allowed || state.contacts.length) set({ contacts: [], names: new Map(), allowed: false });
    return;
  }
  if (Date.now() - readAt < FRESH_MS) return;
  readAt = Date.now();
  const json = await Native.getContacts();
  if (json === last && state.allowed) return;
  last = json;
  set(understand(json));
}
export const readContacts = () => void read().catch(() => {});

/** Asks for the permission if need be. `again`: the person pressed the button for it. */
export async function askForContacts(again = false): Promise<void> {
  if (!asked || again) {
    const answer = await PermissionsAndroid.request(READ_CONTACTS);
    // Android no longer asks: only its settings are left
    if (again && answer === 'never_ask_again') Native.openSetting('app');
    asked = true;
  }
  readContacts();
}

// Changed meanwhile in the contacts app or the settings
AppState.addEventListener('change', now => {
  if (now === 'active' && listeners.size) readContacts();
});

function subscribe(listener: () => void) {
  if (!listeners.size) readContacts();
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
export const useContacts = () => useSyncExternalStore(subscribe, () => state);

/** The name this phone's contacts have for a number, as the backend keeps it. */
export const useContactName = (phone: string | null | undefined) => useSyncExternalStore(subscribe, () => (phone ? state.names.get(phone) : undefined));
