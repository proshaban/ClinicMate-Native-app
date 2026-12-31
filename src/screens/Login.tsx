import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { api, setToken } from '../lib/api';
import { Btn, Card, Screen, Txt } from '../ui/basics';
import { Input } from '../ui/fields';
import { missing } from '../ui/form';
import { layout, useColors } from '../ui/theme';

export default function LoginPage() {
  const c = useColors();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const login = useMutation({
    mutationFn: () => api<{ token: string }>('POST', '/api/auth/login', { email: email.trim(), password, device: 'phone' }),
    onSuccess: session => setToken(session.token),
  });
  const go = () => {
    if (!missing({ email, password })) login.mutate();
  };
  return (
    <Screen>
      <View style={styles.top} />
      <View style={[layout.row, layout.gap]}>
        <Svg width={40} height={40} viewBox="0 0 32 32">
          <Rect width={32} height={32} rx={8} fill={c.accent} />
          <Path d="M13 7h6v6h6v6h-6v6h-6v-6H7v-6h6z" fill={c.onAccent} />
        </Svg>
        <Txt size={26} bold>
          ClinicMate
        </Txt>
      </View>
      <Card style={styles.card}>
        <Txt size={20} bold>
          Log in
        </Txt>
        <Input label="Email" keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" value={email} onChangeText={setEmail} />
        <Input label="Password" secureTextEntry autoCapitalize="none" autoComplete="current-password" value={password} onChangeText={setPassword} onSubmitEditing={go} />
        {login.error && (
          <Txt accessibilityLiveRegion="polite" color={c.bad}>
            {login.error.message}
          </Txt>
        )}
        <Btn kind="primary" title={login.isPending ? 'Logging in…' : 'Log in'} disabled={login.isPending || !email.trim() || !password} onPress={go} />
      </Card>
      <Txt soft size={14}>
        No login yet, or forgot your password? Ask your clinic’s admin.
      </Txt>
    </Screen>
  );
}

const styles = StyleSheet.create({ top: { height: 80 }, card: { gap: 16, padding: 20 } });
