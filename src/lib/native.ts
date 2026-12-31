import { useSyncExternalStore } from 'react';
import { PermissionsAndroid, Platform } from 'react-native';
import Native from '../native/NativeClinic';

/** Calls, as the Android side tells them. */
export type Calls = {
  status: 'offline' | 'connecting' | 'online' | 'reconnecting';
  /** Who is calling right now */
  rings: string[];
  call: { title: string; connected: boolean; ringing: boolean; seconds: number } | null;
};

let calls: Calls = JSON.parse(Native.getCalls());
const listeners = new Set<() => void>();
let watching = false;

function subscribe(listener: () => void) {
  if (!watching) {
    watching = true;
    Native.onCalls(json => {
      calls = JSON.parse(json);
      listeners.forEach(l => l());
    });
    Native.watchCalls();
  }
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
export const useCalls = () => useSyncExternalStore(subscribe, () => calls);

export const toast = (text: string) => Native.toast(text);
export const { dial, dialNumber, goOffline, openCallScreen } = {
  dial: (clientId: string, patientId?: string) => Native.dial(clientId, patientId ?? null),
  dialNumber: (phone: string) => Native.dialNumber(phone),
  goOffline: () => Native.goOffline(),
  openCallScreen: () => Native.openCallScreen(),
};

const { RECORD_AUDIO, POST_NOTIFICATIONS } = PermissionsAndroid.PERMISSIONS;
const needsNotifications = Number(Platform.Version) >= 33;

/** Asks for the microphone when it isn't allowed yet. */
export async function mayUseMic(): Promise<boolean> {
  const answer = await PermissionsAndroid.request(RECORD_AUDIO);
  if (answer === 'granted') return true;
  toast('Calls need the microphone. Allow it for ClinicMate in the phone’s settings.');
  if (answer === 'never_ask_again') Native.openSetting('app');
  return false;
}

export async function goOnline(): Promise<void> {
  if (!(await mayUseMic())) return;
  if (needsNotifications) await PermissionsAndroid.request(POST_NOTIFICATIONS);
  Native.goOnline();
}

/** What this phone still has to allow, so that it rings when the app is not on screen. */
export type Setup = { mic: boolean; notifications: boolean; fullScreen: boolean; battery: boolean; maker: string };
export async function readSetup(): Promise<Setup> {
  const [mic, notifications] = await Promise.all([
    PermissionsAndroid.check(RECORD_AUDIO),
    needsNotifications ? PermissionsAndroid.check(POST_NOTIFICATIONS) : true,
  ]);
  return { mic, notifications, ...JSON.parse(Native.getSetup()) };
}
