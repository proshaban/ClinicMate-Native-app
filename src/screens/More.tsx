import { ContactRound, KeyRound, LogOut, type LucideIcon, Settings, ShieldCheck, Smartphone, Stethoscope, Users } from 'lucide-react-native';
import { setToken } from '../lib/api';
import { useMe } from '../lib/hooks';
import { useCalls } from '../lib/native';
import { useNav } from '../nav';
import { ask, Row, Rows, Screen, Txt } from '../ui/basics';
import { useColors } from '../ui/theme';
import { View } from 'react-native';

type Item = { screen: 'Clients' | 'Doctors' | 'Team' | 'Roles' | 'Settings' | 'Phone' | 'Password'; title: string; icon: LucideIcon; need?: string };
const WORK: Item[] = [
  { screen: 'Clients', title: 'Clients', icon: ContactRound, need: 'clients.view' },
  { screen: 'Doctors', title: 'Doctors', icon: Stethoscope, need: 'doctors.view' },
  { screen: 'Team', title: 'Team', icon: Users, need: 'team.view' },
  { screen: 'Roles', title: 'Roles', icon: ShieldCheck, need: 'roles.view' },
  { screen: 'Settings', title: 'Settings', icon: Settings, need: 'settings.view' },
];
const OWN: Item[] = [
  { screen: 'Phone', title: 'Calls on this phone', icon: Smartphone, need: 'calls.make' },
  { screen: 'Password', title: 'Change password', icon: KeyRound },
];

export default function MorePage() {
  const c = useColors();
  const { me, can } = useMe();
  const { call } = useCalls();
  const nav = useNav();
  const rows = (items: Item[]) =>
    items
      .filter(i => !i.need || can(i.need))
      .map(({ screen, title, icon: Icon }) => <Row key={screen} title={title} lead={<Icon size={20} color={c.soft} />} onPress={() => nav.navigate(screen)} />);
  const work = rows(WORK);
  return (
    <Screen>
      <View>
        <Txt size={20} bold>
          {me?.name}
        </Txt>
        <Txt soft>
          {me?.role.name} · {me?.email}
        </Txt>
      </View>
      {work.length > 0 && <Rows>{work}</Rows>}
      <Rows>
        {rows(OWN)}
        <Row
          title="Log out"
          lead={<LogOut size={20} color={c.soft} />}
          onPress={() => ask('Log out?', call ? 'This ends your call, and calls no longer ring on this phone.' : 'Calls no longer ring on this phone.', 'Log out', () => setToken(null), true)}
        />
      </Rows>
    </Screen>
  );
}
