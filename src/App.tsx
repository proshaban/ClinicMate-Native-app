import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { DarkTheme, DefaultTheme, NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { CalendarDays, LayoutDashboard, Menu, Phone } from 'lucide-react-native';
import { useEffect } from 'react';
import { AppState, StatusBar, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ApiError, setToken } from './lib/api';
import { loadCache, saveCache } from './lib/cache';
import { useApi, useMe, useRefreshAfterCalls, useToken } from './lib/hooks';
import type { Me } from './lib/types';
import type { Screens, Tabs } from './nav';
import { CallBar, OnlineSwitch } from './parts/online';
import CallPage from './screens/Call';
import CallsPage from './screens/Calls';
import ClientPage from './screens/Client';
import ClientsPage from './screens/Clients';
import DashboardPage from './screens/Dashboard';
import DoctorsPage from './screens/Doctors';
import LoginPage from './screens/Login';
import MorePage from './screens/More';
import PasswordPage from './screens/Password';
import PatientPage from './screens/Patient';
import PatientsPage from './screens/Patients';
import PhonePage from './screens/Phone';
import RolesPage from './screens/Roles';
import SettingsPage from './screens/Settings';
import TeamPage from './screens/Team';
import { Btn, Loaded, Screen } from './ui/basics';
import { layout, useColors, useDark } from './ui/theme';

const queries = new QueryClient({
  defaultOptions: {
    queries: {
      gcTime: 3600_000, // a page opened again shows what it had
      // Asking again helps only when the server or the network was the problem
      retry: (count, error) => count < 2 && !(error instanceof ApiError && error.status >= 400 && error.status < 500),
    },
  },
});
loadCache(queries);

const Tab = createBottomTabNavigator<Tabs>();
const Stack = createNativeStackNavigator<Screens>();

export default function App() {
  const c = useColors();
  const dark = useDark();
  useEffect(() => {
    // Nothing is fetched while the app is not on screen
    const watch = AppState.addEventListener('change', state => {
      focusManager.setFocused(state === 'active');
      if (state === 'background') saveCache(queries);
    });
    return () => watch.remove();
  }, []);
  const base = dark ? DarkTheme : DefaultTheme;
  return (
    <SafeAreaProvider>
      <StatusBar barStyle={dark ? 'light-content' : 'dark-content'} />
      <QueryClientProvider client={queries}>
        <NavigationContainer
          theme={{ ...base, colors: { ...base.colors, primary: c.accent, background: c.page, card: c.surface, text: c.ink, border: c.line } }}
        >
          <Gate />
        </NavigationContainer>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}

function Gate() {
  const token = useToken();
  const me = useApi<Me>('/api/auth/me', { enabled: Boolean(token) });
  useEffect(() => {
    if (!token) queries.clear(); // nothing of the person before
  }, [token]);
  if (!token) return <LoginPage />;
  if (!me.data) {
    return (
      <Screen>
        <View style={{ height: 80 }} />
        <Loaded query={me}>{() => null}</Loaded>
        {me.isError && <Btn kind="ghost" title="Log out" onPress={() => setToken(null)} />}
      </Screen>
    );
  }
  if (me.data.mustChangePassword) return <PasswordPage first />;
  return (
    <View style={layout.fill}>
      <Pages />
      <CallBar />
    </View>
  );
}

const Online = () => <OnlineSwitch />;

function Pages() {
  useRefreshAfterCalls();
  return (
    <Stack.Navigator screenOptions={{ headerRight: Online, headerBackButtonDisplayMode: 'minimal' }}>
      <Stack.Screen name="Tabs" component={TabPages} options={{ headerShown: false }} />
      <Stack.Screen name="Patient" component={PatientPage} />
      <Stack.Screen name="Clients" component={ClientsPage} />
      <Stack.Screen name="Client" component={ClientPage} />
      <Stack.Screen name="Call" component={CallPage} />
      <Stack.Screen name="Doctors" component={DoctorsPage} />
      <Stack.Screen name="Team" component={TeamPage} />
      <Stack.Screen name="Roles" component={RolesPage} />
      <Stack.Screen name="Settings" component={SettingsPage} />
      <Stack.Screen name="Phone" component={PhonePage} options={{ title: 'Calls on this phone' }} />
      <Stack.Screen name="Password" component={PasswordPage} options={{ title: 'Change password' }} />
    </Stack.Navigator>
  );
}

type IconProps = { color: string; size: number };
const DashboardIcon = (p: IconProps) => <LayoutDashboard {...p} />;
const PatientsIcon = (p: IconProps) => <CalendarDays {...p} />;
const CallsIcon = (p: IconProps) => <Phone {...p} />;
const MoreIcon = (p: IconProps) => <Menu {...p} />;

function TabPages() {
  const { can } = useMe();
  return (
    <Tab.Navigator screenOptions={{ headerRight: Online }}>
      <Tab.Screen name="Dashboard" component={DashboardPage} options={{ tabBarIcon: DashboardIcon }} />
      {can('patients.view') && <Tab.Screen name="Patients" component={PatientsPage} options={{ tabBarIcon: PatientsIcon }} />}
      {(can('calls.view') || can('calls.make')) && <Tab.Screen name="Calls" component={CallsPage} options={{ tabBarIcon: CallsIcon }} />}
      <Tab.Screen name="More" component={MorePage} options={{ tabBarIcon: MoreIcon }} />
    </Tab.Navigator>
  );
}
