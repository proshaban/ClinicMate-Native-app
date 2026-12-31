import { useState } from 'react';
import { View } from 'react-native';
import { api, setToken } from '../lib/api';
import { useAction } from '../lib/hooks';
import { toast } from '../lib/native';
import { useNav } from '../nav';
import { Btn, Card, Screen, Txt } from '../ui/basics';
import { Input } from '../ui/fields';
import { layout } from '../ui/theme';

const MIN = 12;

/** `first`: a password given by the admin has to be replaced before anything else. */
export default function PasswordPage({ first }: { first?: boolean }) {
  return first ? <Change first onDone={() => {}} /> : <FromMenu />;
}
function FromMenu() {
  const nav = useNav();
  return <Change onDone={() => nav.goBack()} />;
}

function Change({ first, onDone }: { first?: boolean; onDone: () => void }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const save = useAction(() => api<{ token: string }>('POST', '/api/auth/change-password', { currentPassword: current, newPassword: next }), {
    success: 'Password changed. Other devices are signed out.',
    onDone: session => {
      setToken(session.token);
      onDone();
    },
  });
  const secret = { secureTextEntry: true, autoCapitalize: 'none' } as const;
  return (
    <Screen>
      {first && (
        <>
          <View style={{ height: 60 }} />
          <Txt size={24} bold>
            Choose your own password
          </Txt>
          <Txt soft>Do this once before you start.</Txt>
        </>
      )}
      <Card style={layout.gap}>
        <Input label="Current password" {...secret} autoComplete="current-password" value={current} onChangeText={setCurrent} />
        <Input label="New password" {...secret} autoComplete="new-password" hint={`At least ${MIN} characters`} value={next} onChangeText={setNext} />
        <Input label="New password again" {...secret} autoComplete="new-password" value={again} onChangeText={setAgain} />
        <Btn
          kind="primary"
          title={save.isPending ? 'Saving…' : 'Change password'}
          disabled={save.isPending || !current || !next || !again}
          onPress={() => {
            if (next.length < MIN) toast(`The new password needs at least ${MIN} characters`);
            else if (next !== again) toast('The two new passwords are different');
            else save.mutate();
          }}
        />
      </Card>
      {first && <Btn kind="ghost" title="Log out" onPress={() => setToken(null)} />}
    </Screen>
  );
}
