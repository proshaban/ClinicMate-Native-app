import { Phone } from 'lucide-react-native';
import { useContactName } from '../lib/contacts';
import { useMe } from '../lib/hooks';
import { clientName, showPhone } from '../lib/labels';
import { dial, goOnline, useCalls } from '../lib/native';
import type { Named, Reachable } from '../lib/types';
import { ask, Btn, IconBtn } from '../ui/basics';

type Props = { client: Reachable; patient?: Named; label?: string; icon?: boolean; fill?: boolean };

/** The person calls a client themselves, from the clinic's number. Not shown to those who may not call. */
export function CallBack({ client, patient, label = 'Call back', icon, fill }: Props) {
  const { can } = useMe();
  const { status, call } = useCalls();
  const saved = useContactName(client.phone);
  if (!can('calls.make')) return null;

  const phone = showPhone(client.phone);
  const name = patient?.name ?? saved ?? clientName(client);
  const press = () => {
    if (status === 'offline') {
      return ask('Go online first', 'Calls go through the clinic’s number, so this phone has to be online. Then call again.', 'Go online', () => void goOnline());
    }
    const warning = client.doNotCall ? ' This client is marked “Do not call”. That stops the AI, not you.' : '';
    ask(`Call ${name}?`, `${name === phone ? 'It' : phone} rings from the clinic’s number.${warning}`, 'Call', () => dial(client.id, patient?.id));
  };
  return icon ? (
    <IconBtn label={`${label}: ${name}`} icon={Phone} accent disabled={call !== null} onPress={press} />
  ) : (
    <Btn kind="primary" fill={fill} icon={Phone} title={label} disabled={call !== null} onPress={press} />
  );
}
