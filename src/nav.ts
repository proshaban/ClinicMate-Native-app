import { type NavigationProp, type NavigatorScreenParams, type RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import type { CallStatus, PatientStatus } from './lib/types';

export type Tabs = {
  Dashboard: undefined;
  Patients: { status?: PatientStatus; when?: string } | undefined;
  Calls: { status?: CallStatus; from?: string } | undefined;
  More: undefined;
};
export type Screens = {
  Tabs: NavigatorScreenParams<Tabs> | undefined;
  Patient: { id: string };
  Clients: undefined;
  Client: { id: string };
  Call: { id: string };
  Doctors: undefined;
  Team: undefined;
  Roles: undefined;
  Settings: undefined;
  Phone: undefined;
  Password: undefined;
};
export const useNav = () => useNavigation<NavigationProp<Screens>>();
export const useParams = <K extends keyof Screens>() => useRoute<RouteProp<Screens, K>>().params as Screens[K];
