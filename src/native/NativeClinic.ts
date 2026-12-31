import { type CodegenTypes, type TurboModule, TurboModuleRegistry } from 'react-native';

/**
 * The Android side: android/app/src/main/java/com/fewpercents/clinicmate/ClinicModule.kt.
 * Events carry JSON; their types are in src/lib/native.ts.
 */
export interface Spec extends TurboModule {
  getApiUrl(): string;
  getToken(): string | null;
  /** null logs out and goes offline. */
  setToken(token: string | null): void;

  /** What the pages showed last, see src/lib/cache.ts. Gone after a day, and on logout. */
  getCache(): string | null;
  setCache(json: string): void;

  /** How calls stand now. */
  getCalls(): string;
  /** From now on `onCalls` tells every change, first the present state. */
  watchCalls(): void;
  goOnline(): void;
  goOffline(): void;
  dial(clientId: string, patientId: string | null): void;
  dialNumber(phone: string): void;
  /** The phone's contacts as JSON; empty without the permission. */
  getContacts(): Promise<string>;
  openCallScreen(): void;
  toast(text: string): void;

  getSetup(): string;
  openSetting(which: string): void;

  startTest(ticket: string): void;
  stopTest(): void;

  playRecording(callId: string): void;
  pauseRecording(): void;
  seekRecording(seconds: number): void;
  stopRecording(): void;

  readonly onCalls: CodegenTypes.EventEmitter<string>;
  readonly onTest: CodegenTypes.EventEmitter<string>;
  readonly onPlayer: CodegenTypes.EventEmitter<string>;
}

export default TurboModuleRegistry.getEnforcing<Spec>('NativeClinic');
